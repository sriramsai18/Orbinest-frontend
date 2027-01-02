"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { angularDistance, generateCaptureGrid, getNextTarget } from "@/lib/captureGrid";
import { useDeviceOrientation } from "@/hooks/useDeviceOrientation";
import { createClient } from "@/lib/supabase/client";
import { ERR, createErrorEvent, getUserMessage } from "@/lib/errorCodes";

/* When a photo is taken by itself */
const ALIGN_DEG = 1.8, ALIGN_POLE_DEG = 3; // how close the aim has to be
const MAX_TURN_SPEED = 3.5; // degrees per second
const HOLD_MS = 350;
const COOLDOWN_MS = 700;
const MANUAL_DEG = 8; // the Capture button works this close to a point
const SWITCH_DEG = 12, SWITCH_POLE_DEG = 4; // another point has to be this much nearer before the guide changes its mind

/* Hand movement and sensors */
const SHAKE = 2, SHAKE_LATCH_MS = 900, GRAVITY = 9.81;
const SENSOR_WARNING_MS = 2000, SENSOR_LOST_MS = 5000;

/* Camera and upload */
const CAMERA_RETRIES = 3, CAMERA_RETRY_MS = 1500;
const UPLOADS_AT_ONCE = 6, UPLOAD_TRIES = 3, UPLOAD_TIMEOUT_MS = 30_000;
const MIN_PHOTOS = 20; // fewer than this cannot become a room

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const coded = (code) => Object.assign(new Error(getUserMessage(code)), { code });

async function sendPhoto(photo, captureId, roomId) {
  let problem = null;
  for (let attempt = 0; attempt < UPLOAD_TRIES; attempt++) {
    try {
      const form = new FormData();
      form.append("projectId", roomId);
      form.append("captureId", captureId);
      form.append("index", String(photo.index));
      form.append("frame", photo.blob);
      const response = await fetch("/api/captures/upload", { method: "POST", body: form, signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS) });
      if (response.status === 401) throw coded(ERR.UPLOAD_AUTH_EXPIRED);
      if (response.ok) return;
      problem = new Error((await response.json().catch(() => ({}))).error || `The server answered ${response.status}.`);
    } catch (err) {
      if (err.code === ERR.UPLOAD_AUTH_EXPIRED) throw err;
      problem = err.name === "TimeoutError" ? coded(ERR.UPLOAD_TIMEOUT) : err;
    }
    if (attempt < UPLOAD_TRIES - 1) await wait(1000 * 2 ** attempt);
  }
  throw problem;
}

/** A small copy of each photo, shown while the room is being stitched. */
async function thumbnail(canvas) {
  const small = document.createElement("canvas");
  small.height = 120;
  small.width = Math.round((canvas.width / canvas.height) * 120);
  small.getContext("2d").drawImage(canvas, 0, 0, small.width, small.height);
  const blob = await new Promise((r) => small.toBlob(r, "image/jpeg", 0.6));
  return blob ? URL.createObjectURL(blob) : null;
}

/**
 * Camera, motion sensors and upload for one room: 53 photos, one for each point.
 *
 * Values that change on every frame are refs, so the screen can follow them
 * without re-rendering; subscribeFrame() calls back once per frame.
 */
export function useGuidedCapture({ projectId }) {
  const supabase = useMemo(() => createClient(), []);
  const points = useMemo(() => generateCaptureGrid(), []);
  const { requestPermission, orientationRef, angularVelocityRef, hasReceivedDataRef, recenter, stop: stopOrientation } = useDeviceOrientation();

  const videoRef = useRef(null), streamRef = useRef(null), frameRef = useRef(0), listeners = useRef(new Set());
  const [cameraOn, setCameraOn] = useState(false);
  const [cameraError, setCameraError] = useState(null);
  const [cameraLost, setCameraLost] = useState(false);
  const [photos, setPhotos] = useState(() => new Map());
  const photosRef = useRef(photos);
  const [targetId, setTargetId] = useState(null);
  const targetRef = useRef(null);
  const [flash, setFlash] = useState(false);
  const [shaky, setShaky] = useState(false);
  const shakyRef = useRef(false);
  const [sensor, setSensor] = useState("ok"); // ok | quiet | lost
  const sensorRef = useRef("ok");
  const [offline, setOffline] = useState(false);
  const [upload, setUpload] = useState({ state: "idle", done: 0, total: 0, error: null }); // idle | sending | queued | error
  const distanceRef = useRef(180), holdRef = useRef(0);
  const busy = useRef(false), lastShot = useRef(0), cancelled = useRef(false), centred = useRef(false), captureId = useRef(null), sent = useRef(new Set());

  /* ---- connection ---- */
  useEffect(() => {
    const update = () => setOffline(!navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => { window.removeEventListener("online", update); window.removeEventListener("offline", update); };
  }, []);

  /* ---- hands: the phone should turn around its lens and not travel ---- */
  useEffect(() => {
    if (!cameraOn || typeof window.DeviceMotionEvent === "undefined") return undefined;
    let last = 0;
    const onMotion = ({ accelerationIncludingGravity: a }) => {
      const now = performance.now(), pull = Math.hypot(a?.x ?? 0, a?.y ?? 0, a?.z ?? 0);
      if (pull === 0) return; // no accelerometer: some browsers send empty readings
      if (Math.abs(pull - GRAVITY) > SHAKE) last = now;
      const moving = last > 0 && now - last < SHAKE_LATCH_MS;
      if (moving !== shakyRef.current) { shakyRef.current = moving; setShaky(moving); }
    };
    window.addEventListener("devicemotion", onMotion);
    return () => window.removeEventListener("devicemotion", onMotion);
  }, [cameraOn]);

  /* ---- motion sensors going quiet ---- */
  useEffect(() => {
    if (!cameraOn) return undefined;
    let pitch = orientationRef.current.pitch, changed = performance.now();
    const timer = setInterval(() => {
      if (!hasReceivedDataRef.current) return;
      const now = performance.now();
      if (orientationRef.current.pitch !== pitch) { pitch = orientationRef.current.pitch; changed = now; }
      const silent = now - changed, state = silent > SENSOR_LOST_MS ? "lost" : silent > SENSOR_WARNING_MS ? "quiet" : "ok";
      if (state !== sensorRef.current) { sensorRef.current = state; setSensor(state); }
    }, 500);
    return () => clearInterval(timer);
  }, [cameraOn, orientationRef, hasReceivedDataRef]);

  /* ---- taking a photo ---- */
  const shoot = useCallback(async (target) => {
    const video = videoRef.current;
    if (busy.current || !target || !video || video.readyState < 2) return false;
    busy.current = true;
    try {
      const { pitch, yaw, roll } = orientationRef.current;
      const canvas = document.createElement("canvas");
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      canvas.getContext("2d").drawImage(video, 0, 0);
      const blob = await new Promise((r) => canvas.toBlob(r, "image/jpeg", 0.92));
      if (!blob) throw coded(ERR.FRAME_BLOB_FAIL);
      const next = new Map(photosRef.current);
      next.set(target.id, {
        index: target.sequenceIndex, blob, thumb: await thumbnail(canvas),
        pitch, yaw, roll: Number.isFinite(roll) ? roll : 0,
        target_pitch: target.pitch, target_yaw: target.yaw, target_id: target.id, ring: target.ring,
      });
      photosRef.current = next;
      setPhotos(next);
      setFlash(true);
      setTimeout(() => setFlash(false), 150);
      try { navigator.vibrate?.(50); } catch { /* not allowed here */ }
      return true;
    } catch (err) {
      console.error(createErrorEvent(ERR.FRAME_BLOB_FAIL, { error: err?.message, targetId: target.id }));
      return false;
    } finally {
      lastShot.current = performance.now();
      holdRef.current = 0;
      busy.current = false;
    }
  }, [orientationRef]);

  /** The Capture button. `anywhere` is for computers, where nothing tells us the aim. */
  const shootNow = useCallback((anywhere = false) => {
    const target = targetRef.current;
    if (!target || shakyRef.current) return Promise.resolve(false);
    if (anywhere) Object.assign(orientationRef.current, { pitch: target.pitch, yaw: target.yaw, roll: 0 });
    else if (distanceRef.current > MANUAL_DEG) return Promise.resolve(false);
    return shoot(target);
  }, [shoot, orientationRef]);

  /* ---- once per frame ---- */
  const subscribeFrame = useCallback((callback) => {
    listeners.current.add(callback);
    return () => listeners.current.delete(callback);
  }, []);
  useEffect(() => {
    if (!cameraOn) return undefined;
    let steadySince = 0;
    const tick = () => {
      frameRef.current = requestAnimationFrame(tick);
      if (hasReceivedDataRef.current && !centred.current) { centred.current = true; recenter(); } // the first point is straight ahead
      const aim = orientationRef.current, done = photosRef.current, now = performance.now();
      let target = targetRef.current;
      const nearest = getNextTarget(points, done, aim);
      if (!target || done.has(target.id) || !nearest || nearest.ring !== target.ring || angularDistance(nearest, aim) + (Math.abs(target.pitch) > 60 ? SWITCH_POLE_DEG : SWITCH_DEG) < angularDistance(target, aim)) target = nearest;
      if (target?.id !== targetRef.current?.id) { targetRef.current = target; setTargetId(target?.id ?? null); steadySince = 0; }
      distanceRef.current = target ? angularDistance(target, aim) : 180;
      const close = target && distanceRef.current < (Math.abs(target.pitch) > 60 ? ALIGN_POLE_DEG : ALIGN_DEG);
      if (!close || !hasReceivedDataRef.current || angularVelocityRef.current > MAX_TURN_SPEED || shakyRef.current || sensorRef.current !== "ok" || busy.current) {
        steadySince = 0;
        holdRef.current = 0;
      } else {
        steadySince ||= now;
        holdRef.current = Math.min(1, (now - steadySince) / HOLD_MS);
        if (holdRef.current >= 1 && now - lastShot.current > COOLDOWN_MS) shoot(target);
      }
      listeners.current.forEach((callback) => callback());
    };
    tick();
    return () => cancelAnimationFrame(frameRef.current);
  }, [cameraOn, points, shoot, recenter, orientationRef, angularVelocityRef, hasReceivedDataRef]);

  /* ---- camera ---- */
  const startCamera = useCallback(async (attempt = 0) => {
    cancelled.current = false;
    setCameraError(null);
    setCameraLost(false);
    if (!navigator.mediaDevices?.getUserMedia) return setCameraError(getUserMessage(ERR.CAPTURE_HTTPS_REQUIRED));

    // 4:3 is the whole sensor. 16:9 cuts off the top and bottom and leaves gaps in the room.
    let stream = null, problem = null;
    for (const [width, height] of [[1920, 1440], [1280, 960], [1280, 720]]) {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: width }, height: { ideal: height } } });
        break;
      } catch (err) {
        problem = err;
        if (err.name !== "OverconstrainedError") break;
      }
    }
    if (cancelled.current) return stream?.getTracks().forEach((t) => t.stop());
    if (!stream) return setCameraError(getUserMessage(problem?.name === "NotAllowedError" ? ERR.CAPTURE_PERM_DENIED : ERR.CAPTURE_STREAM_INIT_FAIL));

    streamRef.current = stream;
    setCameraOn(true);
    const track = stream.getVideoTracks()[0];
    try {
      // Steady focus and colour from photo to photo. Exposure stays automatic.
      const can = track.getCapabilities?.() ?? {}, set = {};
      if (can.focusMode?.includes("continuous")) set.focusMode = "continuous";
      if (can.exposureMode?.includes("continuous")) set.exposureMode = "continuous";
      if (can.whiteBalanceMode?.includes("manual")) set.whiteBalanceMode = "manual";
      if (Object.keys(set).length) await track.applyConstraints({ advanced: [set] });
    } catch { /* this camera decides for itself */ }

    track.addEventListener("ended", async () => {
      if (cancelled.current) return;
      if (attempt >= CAMERA_RETRIES) return setCameraLost(true);
      await wait(CAMERA_RETRY_MS);
      if (!cancelled.current) startCamera(attempt + 1);
    });
  }, []);

  const stopCamera = useCallback(() => {
    cancelled.current = true;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setCameraOn(false);
  }, []);

  useEffect(() => {
    const video = videoRef.current;
    if (!cameraOn || !video || video.srcObject === streamRef.current) return;
    video.srcObject = streamRef.current;
    video.play().catch(() => {});
  });

  /** Must be called from a tap. Resolves to true when the motion sensors may be used. */
  const begin = useCallback(async () => {
    const answer = await requestPermission();
    if (answer === "denied") return setCameraError(getUserMessage(ERR.CAPTURE_PERM_DENIED));
    return startCamera();
  }, [requestPermission, startCamera]);

  /* ---- keep the screen on, and ask before the page is closed with photos in it ---- */
  const unsaved = photos.size > 0 && upload.state !== "queued";
  useEffect(() => {
    if (!cameraOn && upload.state !== "sending") return undefined;
    let lock = null, gone = false;
    const ask = () => navigator.wakeLock?.request("screen").then((l) => { if (gone) l.release(); else lock = l; }).catch(() => {});
    const again = () => { if (document.visibilityState === "visible") ask(); };
    ask();
    document.addEventListener("visibilitychange", again);
    return () => { gone = true; lock?.release().catch(() => {}); document.removeEventListener("visibilitychange", again); };
  }, [cameraOn, upload.state]);
  useEffect(() => {
    if (!unsaved) return undefined;
    const warn = (event) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [unsaved]);

  useEffect(() => () => {
    cancelled.current = true;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    stopOrientation();
    photosRef.current.forEach((p) => p.thumb && URL.revokeObjectURL(p.thumb));
  }, [stopOrientation]);

  /* ---- upload, then put the room in the stitching queue ----
     Can be called again after a failure: photos that arrived are not sent twice. */
  const submit = useCallback(async () => {
    const list = [...photosRef.current.values()].sort((a, b) => a.index - b.index);
    const fail = (error) => { setUpload((u) => ({ ...u, state: "error", error })); return false; };
    stopCamera();
    setUpload({ state: "sending", done: sent.current.size, total: list.length, error: null });
    try {
      if (!captureId.current) {
        const id = crypto.randomUUID();
        const { data: { user } } = await supabase.auth.getUser();
        const { error } = await supabase.from("captures").insert({ id, project_id: projectId, user_id: user?.id, status: "uploading", frame_count: list.length, frames: [] });
        if (error) return fail("The upload could not start. Check your connection and try again.");
        captureId.current = id;
      }
      const open = list.filter((p) => !sent.current.has(p.index));
      let signedOut = false, missed = 0;
      await Promise.all(Array.from({ length: UPLOADS_AT_ONCE }, async () => {
        for (let photo = open.shift(); photo && !signedOut; photo = open.shift()) {
          try {
            await sendPhoto(photo, captureId.current, projectId);
            sent.current.add(photo.index);
            setUpload((u) => ({ ...u, done: sent.current.size }));
          } catch (err) {
            missed++;
            if (err.code === ERR.UPLOAD_AUTH_EXPIRED) { signedOut = true; await supabase.auth.refreshSession().catch(() => {}); }
          }
        }
      }));
      if (signedOut) return fail(getUserMessage(ERR.UPLOAD_AUTH_EXPIRED));
      if (missed) return fail(`${missed} of ${list.length} photos did not arrive. Keep this page open and send them again.`);

      const response = await fetch(`/api/captures/${captureId.current}/trigger-stitch`, {
        method: "POST", headers: { "Content-Type": "application/json" }, signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
        body: JSON.stringify({ frames: list.map(({ blob, thumb, ...angles }) => angles) }),
      });
      if (!response.ok) return fail((await response.json().catch(() => ({}))).error || "The room could not be queued. Try again.");
      photosRef.current.forEach((p) => { p.blob = null; }); // everything is stored, free the memory
      setUpload((u) => ({ ...u, state: "queued" }));
      return true;
    } catch {
      return fail("The connection dropped. Keep this page open and try again.");
    }
  }, [projectId, supabase, stopCamera]);

  return {
    points, photos, targetId, targetRef, distanceRef, holdRef, orientationRef, subscribeFrame,
    videoRef, cameraOn, cameraError, cameraLost, begin, startCamera,
    shootNow, flash, shaky, sensor, offline,
    upload, submit, enough: photos.size >= MIN_PHOTOS, minimum: MIN_PHOTOS, complete: photos.size >= points.length,
  };
}
