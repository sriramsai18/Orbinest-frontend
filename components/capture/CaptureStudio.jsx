"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { AlertTriangle, Camera, Check, Loader2, MapPin, Move3d, RefreshCw, WifiOff } from "lucide-react";
import CaptureRing, { onDisc } from "./CaptureRing";
import ConfirmModal from "@/components/ConfirmModal";
import StatusDot from "@/components/ui/StatusDot";
import { useGuidedCapture } from "@/hooks/useGuidedCapture";
import { useLiveRows } from "@/hooks/useLiveRows";
import { createClient, signPanoramaUrl } from "@/lib/supabase/client";
import { isStitched, needsReview } from "@/lib/roomStatus";
import { STAGES, stageLabel } from "@/lib/stitchStages";
import "./capture.css";

const Admin360Editor = dynamic(() => import("@/components/Admin360Editor"), { ssr: false });

const RAD = Math.PI / 180;
const VIEW_DEG = 60; // height of the camera picture, for placing the dots over it
const PATIENCE_MS = 25_000; // after this, say that the stitcher may be switched off

/** Where a point of the room lies in the camera picture. x and y are pixels from the middle. */
function inPicture(point, aim, focal) {
  const p = point.pitch * RAD, a = aim.pitch * RAD, turn = (point.yaw - aim.yaw) * RAD;
  const right = Math.cos(p) * Math.sin(turn), ahead = Math.cos(p) * Math.cos(turn), high = Math.sin(p);
  const depth = ahead * Math.cos(a) + high * Math.sin(a), up = high * Math.cos(a) - ahead * Math.sin(a), r = (aim.roll || 0) * RAD;
  const x = right * Math.cos(r) - up * Math.sin(r), y = -right * Math.sin(r) - up * Math.cos(r); // the phone may be held at an angle
  return { x, y, depth, left: (x / depth) * focal, top: (y / depth) * focal };
}

function guideFor(studio, desktop) {
  const target = studio.targetRef.current;
  if (!target) return "All 53 photos are in. Press Start Stitch.";
  if (desktop) return "Press Capture for each point.";
  if (studio.sensor !== "ok") return "Hold the phone still for a moment.";
  if (studio.shaky) return "Turn on the spot. Keep the phone where it is.";
  if (studio.distanceRef.current < 8) return studio.holdRef.current > 0 ? "Hold still." : "Nearly there. Bring the ring onto the dot.";
  const aim = studio.orientationRef.current, up = target.pitch - aim.pitch, side = ((target.yaw - aim.yaw + 540) % 360) - 180;
  if (Math.abs(up) > 20 && Math.abs(up) > Math.abs(side) * Math.cos(aim.pitch * RAD)) return up > 0 ? "Tilt the phone up." : "Tilt the phone down.";
  return side > 0 ? "Turn to the right." : "Turn to the left.";
}

/**
 * One screen from the first photo to the finished room. The wordmark, the ring
 * and the dock stay where they are while the picture behind them changes:
 * camera, then the photos being joined, then the panorama.
 *
 * @param {Object} props
 * @param {Object} props.room            Row of `projects`.
 * @param {string} props.projectName
 * @param {() => void} props.onLeave     Back to the project page.
 * @param {() => Promise<void>} [props.onDiscard]  Given for a new room: delete it again.
 * @param {() => void} props.onRestart   Start this room again with an empty set of photos.
 */
export default function CaptureStudio({ room: firstRow, projectName, onLeave, onDiscard, onRestart }) {
  const supabase = useMemo(() => createClient(), []);
  const [room, setRoom] = useState(firstRow);
  const studio = useGuidedCapture({ projectId: room.id });
  const { points, photos, upload, cameraOn, complete, enough } = studio;
  const [desktop, setDesktop] = useState(false);
  const [guide, setGuide] = useState("");
  const [asking, setAsking] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [starting, setStarting] = useState(false);
  const [late, setLate] = useState(false);
  const [problem, setProblem] = useState(null);
  const [panorama, setPanorama] = useState(null);
  const [placing, setPlacing] = useState(false);
  const stageRef = useRef(null), dotRefs = useRef(new Map()), arrowRef = useRef(null), aimRef = useRef(null), holdRing = useRef(null);

  useEffect(() => { setDesktop(!window.matchMedia("(pointer: coarse)").matches || typeof DeviceOrientationEvent === "undefined"); }, []);

  /* ---- where we are ---- */
  const waitingForStitcher = upload.state === "queued" || room.status === "processing";
  const phase =
    upload.state === "sending" || upload.state === "error" ? "sending"
    : isStitched(room) && upload.state !== "idle" ? "ready"
    : isStitched(room) && firstRow.status !== "capturing" ? "ready"
    : room.status === "failed" && !cameraOn && photos.size === 0 ? "failed"
    : room.status === "failed" && upload.state === "queued" ? "failed"
    : waitingForStitcher ? "stitching"
    : "capture";
  const stage = phase === "ready" ? "ready" : room.stage && room.status === "processing" ? room.stage : "queued";
  const ring = phase === "sending" || phase === "stitching" || phase === "ready";

  /* ---- live updates ---- */
  const takeRow = useCallback((row) => setRoom((old) => ({ ...old, ...row })), []);
  const refresh = useCallback(async () => {
    const { data } = await supabase.from("projects").select("*").eq("id", firstRow.id).maybeSingle();
    if (data) takeRow(data);
  }, [supabase, firstRow.id, takeRow]);
  useLiveRows({ supabase, filter: `id=eq.${firstRow.id}`, active: phase === "stitching", onRow: takeRow, refresh });

  useEffect(() => {
    setLate(false);
    if (phase !== "stitching" || stage !== "queued") return undefined;
    const timer = setTimeout(() => setLate(true), PATIENCE_MS);
    return () => clearTimeout(timer);
  }, [phase, stage]);

  useEffect(() => {
    if (phase !== "ready" || !room.panorama_url) return undefined;
    let active = true;
    signPanoramaUrl(supabase, room.panorama_url).then((url) => active && setPanorama(url));
    return () => { active = false; };
  }, [phase, room.panorama_url, supabase]);

  /* ---- dots over the camera picture, once per frame ---- */
  const latest = useRef(studio);
  latest.current = studio;
  const { subscribeFrame } = studio;
  useEffect(() => {
    if (!cameraOn) return undefined;
    return subscribeFrame(() => {
      const s = latest.current, stageEl = stageRef.current;
      if (!stageEl) return;
      const w = stageEl.clientWidth, h = stageEl.clientHeight, aim = s.orientationRef.current, target = s.targetRef.current;
      const focal = Math.max(h, (w * 4) / 3) / 2 / Math.tan((VIEW_DEG / 2) * RAD);
      points.forEach((point) => {
        const el = dotRefs.current.get(point.id);
        if (!el) return;
        const at = inPicture(point, aim, focal), seen = at.depth > 0.2 && Math.abs(at.left) < w / 2 + 40 && Math.abs(at.top) < h / 2 + 40;
        el.style.visibility = seen ? "visible" : "hidden";
        if (seen) el.style.transform = `translate3d(${(w / 2 + at.left).toFixed(1)}px, ${(h / 2 + at.top).toFixed(1)}px, 0)`;
      });
      if (arrowRef.current) {
        const at = target && inPicture(target, aim, focal);
        const away = at && (at.depth < 0.2 || Math.abs(at.left) > w / 2 - 30 || Math.abs(at.top) > h / 2 - 150);
        arrowRef.current.style.visibility = away ? "visible" : "hidden";
        if (away) arrowRef.current.style.transform = `translate(-50%, -50%) rotate(${(Math.atan2(at.y, at.x) / RAD).toFixed(1)}deg)`;
      }
      if (holdRing.current) holdRing.current.style.strokeDashoffset = String(1 - s.holdRef.current);
      const [x, y] = onDisc(aim.pitch, aim.yaw);
      aimRef.current?.setAttribute("transform", `translate(${x.toFixed(2)} ${y.toFixed(2)})`);
      setGuide(guideFor(s, desktop));
    });
  }, [cameraOn, subscribeFrame, points, desktop]);

  /* ---- actions ---- */
  const start = async () => { setStarting(true); setProblem(null); await studio.begin(); setStarting(false); };
  const again = async () => {
    setProblem(null);
    const response = await fetch(`/api/projects/${room.id}/retry-stitch`, { method: "POST" }).catch(() => null);
    if (response?.ok) return takeRow({ status: "processing", stage: "queued", progress: 0, error_message: null });
    return setProblem((await response?.json().catch(() => null))?.error || "Orbinest could not be reached. Try again.");
  };
  const discard = async () => { setLeaving(true); try { await onDiscard?.(); } finally { onLeave(); } };
  const close = () => (phase === "capture" && (photos.size || onDiscard) ? setAsking(true) : onLeave());

  /* ---- what the ring shows ---- */
  const percent = phase === "ready" ? 100 : phase === "sending" ? Math.round((upload.done / Math.max(1, upload.total)) * 100) : stage === "queued" ? 0 : room.progress || 0;
  const isOn = useCallback((point, i) => (ring ? i < Math.round((percent / 100) * points.length) : photos.has(point.id)), [ring, percent, points.length, photos]);
  const status = phase === "capture" ? `${photos.size} of ${points.length}` : phase === "sending" ? `${upload.done} of ${upload.total} sent` : phase === "failed" ? "Stopped" : stageLabel(stage);
  const pictures = useMemo(() => [...photos.values()].filter((p) => p.thumb), [photos]);
  const at = STAGES.findIndex((s) => s.id === stage);

  return (
    <div ref={stageRef} className="cap" data-phase={phase} data-stage={stage}>
      {/* ---- the picture behind the controls ---- */}
      {phase === "capture" && (
        <div className="cap-layer">
          <video ref={studio.videoRef} playsInline muted autoPlay className="cap-video" data-on={cameraOn || undefined} />
          {cameraOn && (
            <>
              {points.map((point) => (
                <i key={point.id} ref={(el) => { if (el) dotRefs.current.set(point.id, el); else dotRefs.current.delete(point.id); }} className="cap-target" data-next={point.id === studio.targetId || undefined} data-done={photos.has(point.id) || undefined} style={{ visibility: "hidden" }} />
              ))}
              <svg className="cap-sight" viewBox="0 0 80 80" aria-hidden="true">
                <circle cx="40" cy="40" r="34" />
                <path d="M40 2v8M40 70v8M2 40h8M70 40h8" />
                <circle ref={holdRing} cx="40" cy="40" r="34" pathLength="1" className="cap-hold" />
              </svg>
              <svg ref={arrowRef} className="cap-arrow" viewBox="0 0 240 240" aria-hidden="true" style={{ visibility: "hidden" }}><path d="M206 108l13 12-13 12" /></svg>
              <div className="cap-flash" data-on={studio.flash || undefined} />
            </>
          )}
        </div>
      )}
      {(phase === "sending" || phase === "stitching") && (
        <div className="cap-layer cap-join">
          <div className="cap-mosaic" aria-hidden="true">
            {pictures.map((p, i) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={p.target_id} src={p.thumb} alt="" style={{ left: `${((p.target_yaw + 180) / 360) * 100}%`, top: `${((90 - p.target_pitch) / 180) * 100}%`, "--turn": `${((i * 37) % 17) - 8}deg`, "--dx": `${((i * 53) % 29) - 14}%`, "--dy": `${((i * 71) % 31) - 15}%` }} />
            ))}
          </div>
          {phase === "stitching" && (
            <ol className="cap-stages">
              {STAGES.map((s, i) => (
                <li key={s.id} data-state={i < at ? "done" : i === at ? "now" : undefined} aria-current={i === at ? "step" : undefined}>
                  <b>{s.label}</b>{i === at && <span>{s.detail}</span>}
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
      {phase === "ready" && (
        <div className="cap-layer cap-room">
          {panorama && <Admin360Editor projectId={room.id} panoramaUrl={panorama} previewUrl={room.thumbnail_url} initialHotspots={room.hotspots || []} placing={placing} onPlacingChange={setPlacing} quiet />}
        </div>
      )}

      {/* ---- always there ---- */}
      <header className="glass cap-pill">
        <p className="wordmark">Orbinest<span>°</span></p>
        <h1><span>{projectName && `${projectName}, `}</span>{room.title}</h1>
        {phase !== "ready" && <p className="mono cap-badge">{phase === "capture" ? "CAPTURE · 53-PT" : "STITCHER · ENGINE"}</p>}
      </header>
      <div className="glass cap-radar">
        <CaptureRing points={points} ring={ring} isOn={isOn} targetId={cameraOn ? studio.targetId : null} aimRef={aimRef} big={ring ? `${percent}%` : ""} label={`${status}${ring ? `, ${percent}%` : ""}`} />
        <p className="mono">{status}</p>
      </div>
      <StatusDot live ready={phase === "ready"} label={status} className="cap-status" />

      <div className="cap-dock">
        {phase === "capture" && !cameraOn && (
          <div className="glass cap-card">
            <h2>{photos.size ? "The camera is off" : "Stand in the middle of the room"}</h2>
            {photos.size ? <p>{photos.size} photos are still here. Turn the camera on and carry on, or stitch what you have.</p> : (
              <ul>
                <li>Hold the phone upright in front of you.</li>
                <li>Keep it in one spot and step around it. If the phone travels, the walls bend.</li>
                <li>Line up with a dot and the photo takes itself. There are 53, which is about six minutes.</li>
              </ul>
            )}
            {desktop && <p className="cap-computer">You are on a computer, so the photos will not know where they point. Use a phone for a real room.</p>}
          </div>
        )}
        {studio.cameraError && phase === "capture" && <p role="alert" className="notice cap-note"><AlertTriangle />{studio.cameraError}</p>}
        {studio.cameraLost && phase === "capture" && <p role="alert" className="notice cap-note"><AlertTriangle />The camera stopped. Your photos are still here.</p>}
        {studio.offline && phase !== "ready" && <p className="notice cap-note"><WifiOff />You are offline. Keep this page open; photos are sent when you are back.</p>}
        {upload.state === "error" && <p role="alert" className="notice cap-note"><AlertTriangle />{upload.error}</p>}
        {phase === "stitching" && late && <p className="notice cap-note"><AlertTriangle />The stitcher is not running yet. Your photos are saved, and this room starts when the stitcher is switched on.</p>}
        {phase === "failed" && <p role="alert" className="notice cap-note"><AlertTriangle />{room.error_message || "This room could not be stitched."}</p>}
        {phase === "ready" && needsReview(room) && !placing && <p className="notice cap-note"><AlertTriangle />Some photos may not line up. Look around before you publish.</p>}
        {problem && <p role="alert" className="notice cap-note"><AlertTriangle />{problem}</p>}
        {phase === "capture" && cameraOn && <p className="cap-guide" aria-live="polite">{guide}</p>}
        {phase === "ready" && placing && <p className="cap-guide" aria-live="polite">Tap the material you want to name.</p>}
        {phase === "ready" && !placing && <p className="cap-guide cap-guide-small"><Move3d aria-hidden="true" />Drag to look around</p>}

        <div className="cap-actions">
          {phase === "capture" && !cameraOn && <button type="button" className="btn btn-primary" onClick={start} disabled={starting}>{starting ? <Loader2 className="animate-spin" /> : <Camera />}{photos.size ? "Turn Camera On" : "Start Capture"}</button>}
          {phase === "capture" && cameraOn && !complete && <button type="button" className="btn btn-primary" onClick={() => studio.shootNow(desktop)}><Camera />Capture</button>}
          {phase === "capture" && enough && <button type="button" className={`btn ${complete ? "btn-primary" : "btn-quiet"}`} onClick={studio.submit}><Check />Start Stitch</button>}
          {phase === "sending" && <button type="button" className="btn btn-primary" onClick={studio.submit} disabled={upload.state === "sending"}>{upload.state === "sending" ? <Loader2 className="animate-spin" /> : <RefreshCw />}{upload.state === "sending" ? "Sending Photos" : "Start Stitch"}</button>}
          {phase === "failed" && room.can_restitch !== false && <button type="button" className="btn btn-primary" onClick={again}><RefreshCw />Stitch Again</button>}
          {phase === "failed" && <button type="button" className="btn btn-quiet" onClick={onRestart}><Camera />Capture Again</button>}
          {phase === "ready" && !placing && <button type="button" className="btn btn-quiet" onClick={() => setPlacing(true)} disabled={!panorama}><MapPin />Add Material Hotspot</button>}
          {phase === "ready" && !placing && <a className="btn btn-primary" href={`/projects/${room.id}`}><Move3d />Open 3D Tour</a>}
          {phase === "ready" && placing && <button type="button" className="btn btn-quiet" onClick={() => setPlacing(false)}>Done</button>}
          {!placing && phase !== "sending" && <button type="button" className="btn btn-text" onClick={close}>{phase === "capture" ? "Cancel" : "Back to Project"}</button>}
        </div>
        {phase === "stitching" && !late && <p className="cap-small">You can close this page. The room carries on by itself.</p>}
      </div>

      <ConfirmModal
        open={asking} variant="danger" loading={leaving}
        title={photos.size ? `Throw away ${photos.size} ${photos.size === 1 ? "photo" : "photos"}?` : "Leave without photos?"}
        message={onDiscard ? `${room.title} has not been stitched, so the room is removed as well.` : "The photos you just took have not been sent."}
        confirmLabel={onDiscard ? "Remove Room" : "Leave"} cancelLabel="Keep Going"
        onConfirm={discard} onCancel={() => !leaving && setAsking(false)}
      />
    </div>
  );
}
