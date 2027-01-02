#!/usr/bin/env python3
"""Orbinest stitching worker.

Runs on the computer that has the stitcher. It asks Supabase for the next
captured room, downloads the photos, runs stitch_room.py, uploads the panorama
and deletes the photos once the finished panorama is safely stored.

    python orbinest_worker.py            keep working until you press Ctrl+C
    python orbinest_worker.py --once     stitch what is waiting, then stop
    python orbinest_worker.py --check    test the settings and stop

Settings are read from the file .env next to this script (see .env.example).
The website never needs to reach this computer, so no port has to be opened.
"""
from __future__ import annotations

import argparse
import base64
import csv
import hashlib
import json
import os
import shutil
import socket
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

HERE = Path(__file__).resolve().parent
RAW, FINISHED = "raw-captures", "panoramas"
MIN_PHOTOS = 20

# What stitch_room.py prints, and what that means for the person watching.
# Each entry: text in the line, how many times it has to appear, stage, percent.
STEPS = [
    ("photo check:", 1, "features", 14), ("graph:", 1, "features", 20),
    ("verified", 1, "alignment", 36), ("graph:", 2, "alignment", 42), ("verified", 2, "alignment", 50),
    ("camera positions:", 1, "alignment", 58),
    ("depth map:", 1, "alignment", 60), ("alignment by pixels:", 1, "alignment", 64), ("alignment by pixels:", 2, "alignment", 68),
    ("seam refinement:", 1, "blending", 76), ("rendering", 1, "blending", 84),
]


class Trouble(Exception):
    """A problem described in words the person at the dashboard can use."""


def say(text: str) -> None:
    print(time.strftime("%H:%M:%S"), text, flush=True)


# ------------------------------------------------------------------ settings
def read_env(path: Path) -> None:
    if not path.exists():
        return
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if line and not line.startswith("#") and "=" in line:
            key, value = line.split("=", 1)
            os.environ.setdefault(key.strip(), value.strip().strip("\"'"))


def yes(name: str) -> bool:
    return os.environ.get(name, "").strip().lower() in ("1", "true", "yes", "on")


class Settings:
    def __init__(self) -> None:
        read_env(HERE / ".env")
        self.url = os.environ.get("SUPABASE_URL", "").rstrip("/")
        self.key = os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "")
        self.stitcher = Path(os.environ.get("STITCHER_DIR", "")).expanduser()
        self.python = os.environ.get("STITCHER_PYTHON") or sys.executable
        self.work = Path(os.environ.get("WORK_DIR") or HERE / "rooms").expanduser()
        self.width = int(os.environ.get("PANORAMA_WIDTH") or 8192)
        self.match_side = int(os.environ.get("MATCH_SIDE") or 640)
        self.hfov = os.environ.get("HFOV", "").strip()
        self.checkpoint = os.environ.get("CHECKPOINT", "").strip()
        self.keep_photos, self.keep_local = yes("KEEP_PHOTOS"), yes("KEEP_LOCAL_COPY")
        self.poll = max(2.0, float(os.environ.get("POLL_SECONDS") or 5))
        self.port, self.secret = int(os.environ.get("WORKER_PORT") or 0), os.environ.get("STITCH_WORKER_SECRET", "")
        self.name = f"{socket.gethostname()}-{os.getpid()}"

    def problems(self) -> list[str]:
        out = []
        if not self.url.startswith("http"):
            out.append("SUPABASE_URL is missing.")
        if not self.key:
            out.append("SUPABASE_SERVICE_ROLE_KEY is missing.")
        elif self.key.startswith("sb_publishable_") or role_of(self.key) == "anon":
            out.append("SUPABASE_SERVICE_ROLE_KEY holds the public key. Use the service_role (secret) key here.")
        if not (self.stitcher / "stitch_room.py").is_file():
            out.append(f"STITCHER_DIR has no stitch_room.py in it: {self.stitcher}")
        if self.checkpoint and not Path(self.checkpoint).expanduser().is_file():
            out.append(f"CHECKPOINT was not found: {self.checkpoint}")
        if not 1024 <= self.width <= 16380:
            out.append("PANORAMA_WIDTH must be between 1024 and 16380.")
        if self.port and not self.secret:
            out.append("WORKER_PORT needs STITCH_WORKER_SECRET as well.")
        return out


def role_of(key: str) -> str | None:
    try:
        part = key.split(".")[1]
        return json.loads(base64.urlsafe_b64decode(part + "=" * (-len(part) % 4))).get("role")
    except Exception:  # noqa: BLE001  (new-style keys are not tokens)
        return None


# ------------------------------------------------------------------ Supabase
class Supabase:
    def __init__(self, s: Settings) -> None:
        self.url, self.headers = s.url, {"apikey": s.key, "Authorization": f"Bearer {s.key}"}

    def call(self, method: str, path: str, body: bytes | None = None, headers: dict | None = None, timeout: float = 120) -> bytes:
        for attempt in range(4):
            request = urllib.request.Request(self.url + path, data=body, method=method, headers={**self.headers, **(headers or {})})
            try:
                with urllib.request.urlopen(request, timeout=timeout) as answer:
                    return answer.read()
            except urllib.error.HTTPError as e:
                text = e.read().decode("utf-8", "replace")[:300]
                if e.code not in (408, 429, 500, 502, 503, 504) or attempt == 3:
                    raise Trouble(f"Supabase answered {e.code} to {method} {path.split('?')[0]}: {text}") from None
            except (urllib.error.URLError, TimeoutError, ConnectionError) as e:
                if attempt == 3:
                    raise Trouble(f"Supabase could not be reached: {getattr(e, 'reason', e)}") from None
            time.sleep(1.5 * 2 ** attempt)
        raise AssertionError("unreachable")

    def rpc(self, name: str, **values):
        out = self.call("POST", f"/rest/v1/rpc/{name}", json.dumps(values).encode(), {"Content-Type": "application/json"}, 30)
        return json.loads(out) if out else None

    @staticmethod
    def _object(bucket: str, name: str) -> str:
        return f"{bucket}/{urllib.parse.quote(name)}"

    def download(self, bucket: str, name: str) -> bytes:
        return self.call("GET", f"/storage/v1/object/{self._object(bucket, name)}")

    def upload(self, bucket: str, name: str, data: bytes, kind: str) -> str:
        """Stores a file, reads it back to be sure it arrived, and returns its public address."""
        self.call("POST", f"/storage/v1/object/{self._object(bucket, name)}", data,
                  {"Content-Type": kind, "x-upsert": "true", "Cache-Control": "max-age=31536000"}, 600)
        back = self.call("GET", f"/storage/v1/object/{self._object(bucket, name)}?check={time.time_ns()}", timeout=600)
        digest = hashlib.sha256(data).hexdigest()
        if hashlib.sha256(back).hexdigest() != digest:
            raise Trouble(f"{name} did not arrive complete. Nothing was deleted.")
        # The file keeps its name when a room is stitched again, so the address carries a version.
        return f"{self.url}/storage/v1/object/public/{self._object(bucket, name)}?v={digest[:10]}"

    def names(self, bucket: str, folder: str) -> list[str]:
        out = self.call("POST", f"/storage/v1/object/list/{bucket}",
                        json.dumps({"prefix": folder, "limit": 1000}).encode(), {"Content-Type": "application/json"}, 60)
        return [f"{folder}/{f['name']}" for f in json.loads(out)]

    def remove(self, bucket: str, names: list[str]) -> None:
        self.call("DELETE", f"/storage/v1/object/{bucket}", json.dumps({"prefixes": names}).encode(), {"Content-Type": "application/json"})


# ------------------------------------------------------------------ one room
class Job:
    def __init__(self, s: Settings, db: Supabase, capture: dict) -> None:
        self.s, self.db, self.capture, self.id, self.room = s, db, capture, capture["id"], capture["project_id"]
        self.folder = s.work / self.id
        self.stage, self.percent, self.lost = "features", 2, threading.Event()

    def report(self, stage: str | None = None, percent: int | None = None) -> None:
        self.stage, self.percent = stage or self.stage, max(self.percent, percent or 0)
        if self.db.rpc("report_stitch", capture=self.id, worker_name=self.s.name, new_stage=self.stage, new_progress=self.percent) is False:
            self.lost.set()

    def stay_alive(self, stop: threading.Event) -> None:
        while not stop.wait(30):
            try:
                self.report()
            except Trouble as e:
                say(f"  {e}")

    def fetch(self) -> Path:
        photos = self.folder / "photos"
        photos.mkdir(parents=True, exist_ok=True)
        frames = {}
        for f in self.capture.get("frames") or []:
            # One photo for each point. Older captures have three exposures; take the middle one.
            point = f.get("target_id") or f["index"]
            if point not in frames or abs(f.get("ev") or 0) < abs(frames[point].get("ev") or 0):
                frames[point] = f
        frames = sorted(frames.values(), key=lambda f: f["index"])
        if len(frames) < MIN_PHOTOS:
            raise Trouble(f"Only {len(frames)} photos arrived. A room needs at least {MIN_PHOTOS}, and 53 is best. Capture the room again.")
        done = 0

        def one(frame: dict) -> dict | None:
            name = f"{frame['index']:03d}.jpg"
            try:
                data = self.db.download(RAW, f"{self.id}/{name}")
                if data[:2] != b"\xff\xd8":
                    raise Trouble("the file is not a JPEG")
            except Trouble as e:
                say(f"  photo {name} is missing: {e}")
                return None
            (photos / name).write_bytes(data)
            return {"filename": name, **{k: f"{float(frame.get(k) or 0):.4f}" for k in ("pitch", "yaw", "roll")}}

        rows = []
        with ThreadPoolExecutor(6) as pool:
            for row in pool.map(one, frames):
                done += 1
                rows += [row] if row else []
                if done % 10 == 0:
                    self.report("features", 2 + round(9 * done / len(frames)))
        if len(rows) < max(MIN_PHOTOS, 0.8 * len(frames)):
            raise Trouble(f"Only {len(rows)} of {len(frames)} photos could be read. Capture the room again.")
        with open(photos / "poses.csv", "w", newline="", encoding="utf-8") as f:
            out = csv.DictWriter(f, ["filename", "pitch", "yaw", "roll"])
            out.writeheader()
            out.writerows(rows)
        return photos

    def stitch(self, photos: Path) -> tuple[Path, dict]:
        out = self.folder / "result"
        command = [self.s.python, "-u", str(self.s.stitcher / "stitch_room.py"), str(photos), "--guided-grid", "--unit", "deg",
                   "--width", str(self.s.width), "--match-side", str(self.s.match_side), "--out", str(out)]
        if self.s.hfov:
            command += ["--hfov", self.s.hfov]
        if self.s.checkpoint:
            command += ["--checkpoint", str(Path(self.s.checkpoint).expanduser())]
        env = {**os.environ, "PYTHONUTF8": "1", "PYTHONIOENCODING": "utf-8"}
        env.pop("SUPABASE_SERVICE_ROLE_KEY", None)  # the stitcher has no use for the key
        process = subprocess.Popen(command, cwd=self.s.stitcher, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, encoding="utf-8", errors="replace")
        seen: dict[str, int] = {}
        tail: list[str] = []
        watcher = threading.Thread(target=lambda: (self.lost.wait(), process.poll() is None and process.kill()), daemon=True)
        watcher.start()
        with open(self.folder / "stitcher.log", "w", encoding="utf-8") as log:
            for line in process.stdout:
                log.write(line)
                tail = (tail + [line.strip()])[-4:]
                say("  " + line.rstrip())
                for text in {t for t, *_ in STEPS}:
                    if line.startswith(text):
                        seen[text] = seen.get(text, 0) + 1
                        for t, count, stage, percent in STEPS:
                            if t == text and count == seen[text]:
                                self.report(stage, percent)
        code = process.wait()
        if self.lost.is_set():
            raise Trouble("This room was taken back from the queue.")
        if code:
            reason = next((t for t in reversed(tail) if t), "").removeprefix("error: ").replace(str(photos) + os.sep, "")
            raise Trouble("The stitcher ran out of memory. Lower PANORAMA_WIDTH and try again." if "memory" in reason.lower()
                          else f"The stitcher stopped: {reason[:200]}")
        report = json.loads((out / "report.json").read_text(encoding="utf-8"))
        return out / "panorama.jpg", report

    def publish(self, picture: Path, report: dict) -> bool:
        import cv2  # already needed by the stitcher

        image = cv2.imread(str(picture))
        if image is None:
            raise Trouble("The stitcher finished without a panorama.")
        self.report("blending", 92)
        ok, full = cv2.imencode(".webp", image, [cv2.IMWRITE_WEBP_QUALITY, 88])
        small = cv2.resize(image, (1024, 512), interpolation=cv2.INTER_AREA)
        ok2, thumb = cv2.imencode(".webp", small, [cv2.IMWRITE_WEBP_QUALITY, 60])
        if not (ok and ok2):
            raise Trouble("The panorama could not be saved as WebP.")
        full_url = self.db.upload(FINISHED, f"{self.room}.webp", full.tobytes(), "image/webp")
        thumb_url = self.db.upload(FINISHED, f"{self.room}_thumb.webp", thumb.tobytes(), "image/webp")
        coverage, missing = report["stats"].get("coverage") or 0, len(report.get("missing_targets") or [])
        review = coverage < 0.95 or missing > 5
        if not self.db.rpc("finish_stitch", capture=self.id, worker_name=self.s.name, panorama=full_url, thumbnail=thumb_url, needs_review=review):
            raise Trouble("This room was taken back from the queue.")
        say(f"  ready: {image.shape[1]} x {image.shape[0]}, {100 * coverage:.0f}% covered" + (", needs a look" if review else ""))
        return review

    def delete_photos(self) -> None:
        """Only this capture's photos, and only after its panorama was stored and read back."""
        names = self.db.names(RAW, self.id)
        names = [n for n in names if n.startswith(self.id + "/")]
        if names:
            self.db.remove(RAW, names)
        if self.db.names(RAW, self.id):
            say("  some photos could not be deleted")
            return
        self.db.rpc("photos_deleted", capture=self.id)
        say(f"  deleted {len(names)} photos from Supabase")

    def run(self) -> None:
        say(f"room {self.room}: {self.capture.get('frame_count')} photos")
        stop = threading.Event()
        threading.Thread(target=self.stay_alive, args=(stop,), daemon=True).start()
        finished = False
        try:
            picture, report = self.stitch(self.fetch())
            review = self.publish(picture, report)
            finished = True
            if review or self.s.keep_photos or self.capture.get("keep_photos"):
                say("  photos kept")
            else:
                self.delete_photos()
        except Exception as e:  # noqa: BLE001  (one bad room must not stop the queue)
            reason = str(e) if isinstance(e, Trouble) else f"Unexpected problem in the worker: {type(e).__name__}: {e}"
            say(f"  {'after finishing' if finished else 'failed'}: {reason}")
            if not finished and not self.lost.is_set():
                try:
                    self.db.rpc("fail_stitch", capture=self.id, worker_name=self.s.name, reason=reason)
                except Trouble as e2:
                    say(f"  {e2}")
        finally:
            stop.set()
            if finished and not self.s.keep_local:
                shutil.rmtree(self.folder, ignore_errors=True)


# ------------------------------------------------------------------ main loop
def listen(s: Settings, wake: threading.Event) -> None:
    """Optional: lets the website say "there is work" so a room starts at once."""
    class Door(BaseHTTPRequestHandler):
        def do_POST(self):  # noqa: N802
            import hmac
            allowed = self.path == "/stitch" and hmac.compare_digest(self.headers.get("X-Worker-Secret", ""), s.secret)
            if allowed:
                wake.set()
            self.send_response(202 if allowed else 403)
            self.end_headers()

        def log_message(self, *_):
            pass

    threading.Thread(target=ThreadingHTTPServer(("0.0.0.0", s.port), Door).serve_forever, daemon=True).start()
    say(f"listening on port {s.port}")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--once", action="store_true", help="stitch what is waiting, then stop")
    parser.add_argument("--check", action="store_true", help="test the settings and stop")
    args = parser.parse_args()
    s = Settings()
    problems = s.problems()
    if problems:
        print("Fix these in worker/.env:\n  " + "\n  ".join(problems), file=sys.stderr)
        return 2
    db = Supabase(s)
    if args.check:
        db.call("GET", "/rest/v1/captures?select=id,keep_photos&limit=1")
        say("Supabase answers, migration 0015 is in place and the stitcher was found.")
        return 0
    wake = threading.Event()
    if s.port:
        listen(s, wake)
    say("waiting for rooms" if not args.once else "looking for rooms")
    while True:
        try:
            jobs = db.rpc("claim_capture", worker_name=s.name)
        except Trouble as e:
            if args.once:
                print(e, file=sys.stderr)
                return 1
            say(str(e))
            jobs = None
        if jobs:
            Job(s, db, jobs[0]).run()
            continue
        if args.once:
            return 0
        wake.wait(s.poll)
        wake.clear()


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except KeyboardInterrupt:
        print()
