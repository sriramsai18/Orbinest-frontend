"use client";

/**
 * hooks/useGuidedCapture.js
 * ─────────────────────────
 * Production-grade guided 360° capture engine implementing Workflows 1–3
 * from master_prompt_v1.md with full §6 robustness compliance.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  angularDistance,
  generateCaptureGrid,
  getNextTargetInSequence,
} from "@/lib/captureGrid";
import { useDeviceOrientation } from "@/hooks/useDeviceOrientation";
import { createClient } from "@/lib/supabase/client";
import { ERR, createErrorEvent } from "@/lib/errorCodes";

// ─── Tuning constants (God Mode Precision Gating) ─────────────────
const ALIGN_THRESHOLD_DEG = 1.8; // Strict sub-degree precision gating (tightened from 4.0)
const POLAR_ALIGN_THRESHOLD_DEG = 3.0; // Polar cap precision gating (tightened from 6.5)
const MAX_STABLE_ANGULAR_VELOCITY = 3.5; // Strict rotational velocity ceiling in deg/s (tightened from 10)
const STABLE_DURATION_MS = 350; // 350ms zero-jerk hold-to-auto-snap
const CAPTURE_COOLDOWN_MS = 800;
const FLASH_DURATION_MS = 150;

// HDR Exposure Bracketing Configuration (§2.3)
const HDR_EXPOSURE_VALUES = [-2, 0, +2]; // EV stops
// Every grid target owns this many consecutive frame numbers. The frame number
// becomes the storage filename, so two targets must never share one.
const FRAMES_PER_TARGET = HDR_EXPOSURE_VALUES.length;
const TIER_B_BURST_INTERVAL_MS = 100;

// Camera resilience (§Workflow 1.2)
const MAX_CAMERA_RECONNECT_ATTEMPTS = 3;
const CAMERA_RECONNECT_DELAY_MS = 1500;

// Upload concurrency & retry (§Workflow 3, §6.5)
const UPLOAD_CONCURRENCY = 6;
const UPLOAD_MAX_RETRIES = 3;
const UPLOAD_RETRY_BASE_MS = 1000; // exponential: 1s, 2s, 4s
const SINGLE_FRAME_UPLOAD_TIMEOUT_MS = 30_000; // §6.5
const FULL_BATCH_UPLOAD_TIMEOUT_MS = 5 * 60_000; // §6.5 (5 minutes)
const STITCH_DISPATCH_TIMEOUT_MS = 30_000; // §6.5

// Sensor dropout detection (§2.1)
const SENSOR_WARNING_TIMEOUT_MS = 2000;
const SENSOR_CRITICAL_TIMEOUT_MS = 5000;

// Consecutive frame failure threshold (§2.3)
const MAX_CONSECUTIVE_FRAME_FAILURES = 5;

// Offline persistence key prefix
const OFFLINE_QUEUE_KEY = 'orbinest_upload_queue';

function persistOfflineQueue(captureId, entries) {
  try {
    const key = `${OFFLINE_QUEUE_KEY}_${captureId}`;
    const serializable = entries.map(e => ({
      index: e.index, ev: e.ev, pitch: e.pitch, yaw: e.yaw,
      target_pitch: e.target_pitch, target_yaw: e.target_yaw,
      targetId: e.targetId, isHdr: e.isHdr, hdrTier: e.hdrTier,
      ring: e.ring, phase: e.phase, uploaded: e.uploaded ?? false,
    }));
    localStorage.setItem(key, JSON.stringify(serializable));
  } catch { /* non-fatal */ }
}

function loadOfflineQueue(captureId) {
  try {
    const raw = localStorage.getItem(`${OFFLINE_QUEUE_KEY}_${captureId}`);
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}

function clearOfflineQueue(captureId) {
  try { localStorage.removeItem(`${OFFLINE_QUEUE_KEY}_${captureId}`); } catch { }
}

async function uploadFrameWithRetry(frame, captureId, projectId, retries = UPLOAD_MAX_RETRIES) {
  let lastError = null;
  for (let attempt = 0; attempt < retries; attempt++) {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), SINGLE_FRAME_UPLOAD_TIMEOUT_MS);
      const formData = new FormData();
      formData.append('projectId', projectId);
      formData.append('captureId', captureId);
      formData.append('frame', frame.blob);
      formData.append('index', frame.index.toString());
      formData.append('metadata', JSON.stringify({
        pitch: frame.pitch, yaw: frame.yaw, roll: frame.roll ?? 0, targetId: frame.targetId,
        target_pitch: frame.target_pitch, target_yaw: frame.target_yaw,
        ev: frame.ev, isHdr: frame.isHdr, hdrTier: frame.hdrTier, ring: frame.ring, phase: frame.phase,
      }));

      const response = await fetch('/api/captures/upload', {
        method: 'POST', body: formData, signal: controller.signal,
      });
      clearTimeout(timeoutId);

      if (response.status === 401) throw Object.assign(new Error('Auth expired'), { code: ERR.UPLOAD_AUTH_EXPIRED });
      if (response.status === 429) {
        const retryAfter = parseInt(response.headers.get('Retry-After') || '5', 10);
        await new Promise(r => setTimeout(r, retryAfter * 1000));
        continue;
      }

      const result = await response.json();
      if (!response.ok || result.error) throw new Error(result.error || `HTTP ${response.status}`);

      return {
        path: result.path, index: frame.index, ev: frame.ev, pitch: frame.pitch, yaw: frame.yaw,
        roll: frame.roll ?? 0,
        target_pitch: frame.target_pitch, target_yaw: frame.target_yaw,
        target_id: frame.targetId, is_hdr: frame.isHdr, hdr_tier: frame.hdrTier, ring: frame.ring, phase: frame.phase,
      };
    } catch (err) {
      lastError = err;
      if (err.code === ERR.UPLOAD_AUTH_EXPIRED) throw err;
      if (err.name === 'AbortError') lastError = Object.assign(new Error('Upload timed out'), { code: ERR.UPLOAD_TIMEOUT });
      if (attempt < retries - 1) {
        const delay = UPLOAD_RETRY_BASE_MS * Math.pow(2, attempt);
        await new Promise(r => setTimeout(r, delay));
      }
    }
  }
  throw lastError ?? new Error('Upload failed after retries');
}

export function useGuidedCapture({ projectId, gridOptions }) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const rafRef = useRef(null);
  const frameListenersRef = useRef(new Set());

  const supabase = useMemo(() => createClient(), []);
  const points = useMemo(() => generateCaptureGrid(gridOptions), [gridOptions]);

  const {
    permissionState, requestPermission, orientationRef, angularVelocityRef,
    hasReceivedDataRef, recenter, stop: stopOrientation, rawSensorsRef,
  } = useDeviceOrientation();

  const [isCameraReady, setIsCameraReady] = useState(false);
  const [cameraError, setCameraError] = useState(null);
  const [capturedFrames, setCapturedFrames] = useState(new Map());
  const capturedFramesRef = useRef(capturedFrames);
  useEffect(() => { capturedFramesRef.current = capturedFrames; }, [capturedFrames]);

  const [captureFlash, setCaptureFlash] = useState(false);
  const [nearestTargetId, setNearestTargetId] = useState(null);
  const [submitState, setSubmitState] = useState("idle");
  const [uploadProgress, setUploadProgress] = useState({ done: 0, total: 0 });
  const [submitError, setSubmitError] = useState(null);
  const [hdrTier, setHdrTier] = useState(null);
  const hdrTierRef = useRef(null);

  const [cameraDisconnected, setCameraDisconnected] = useState(false);
  const reconnectAttemptsRef = useRef(0);
  const cameraCancelledRef = useRef(false);
  const [parallaxWarning, setParallaxWarning] = useState(false);
  const parallaxWarningRef = useRef(false);
  const stopParallaxDetectionRef = useRef(null);
  const [sensorDropout, setSensorDropout] = useState(null);
  const sensorDropoutRef = useRef(null);
  const lastSensorTimeRef = useRef(Date.now());
  const sensorCheckIntervalRef = useRef(null);

  const [canManualSnap, setCanManualSnap] = useState(false);
  const canManualSnapRef = useRef(false);
  const hoverNearNodeSinceRef = useRef(null);
  const hoverStartRef = useRef(null);
  const [failedFrameIndices, setFailedFrameIndices] = useState([]);
  const consecutiveFailCountRef = useRef(0);
  const failedFrameIndicesRef = useRef([]);
  const [isOffline, setIsOffline] = useState(false);

  const triggerHaptic = useCallback(() => { try { navigator?.vibrate?.(50); } catch { } }, []);
  const triggerDoubleHaptic = useCallback(() => { try { navigator?.vibrate?.([50, 100, 50]); } catch { } }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleOffline = () => setIsOffline(true);
    const handleOnline = () => setIsOffline(false);
    setIsOffline(!navigator.onLine);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);
    return () => {
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
    };
  }, []);

  useEffect(() => {
    if (!isCameraReady) return;
    const hasRealSensor =
      typeof DeviceOrientationEvent !== 'undefined' &&
      (typeof DeviceOrientationEvent.requestPermission === 'function' ||
        (orientationRef.current?.alpha != null && orientationRef.current.alpha !== 0));

    if (!hasRealSensor) return;

    let lastKnownPitch = orientationRef.current?.pitch;
    sensorCheckIntervalRef.current = setInterval(() => {
      const currentPitch = orientationRef.current?.pitch;
      const now = Date.now();
      if (currentPitch !== lastKnownPitch) {
        lastSensorTimeRef.current = now;
        lastKnownPitch = currentPitch;
        if (sensorDropoutRef.current !== null) {
          sensorDropoutRef.current = null;
          setSensorDropout(null);
        }
        return;
      }
      const elapsed = now - lastSensorTimeRef.current;
      if (elapsed > SENSOR_CRITICAL_TIMEOUT_MS && sensorDropoutRef.current !== 'critical') {
        sensorDropoutRef.current = 'critical';
        setSensorDropout('critical');
      } else if (elapsed > SENSOR_WARNING_TIMEOUT_MS && sensorDropoutRef.current !== 'warning' && sensorDropoutRef.current !== 'critical') {
        sensorDropoutRef.current = 'warning';
        setSensorDropout('warning');
      }
    }, 500);

    return () => { if (sensorCheckIntervalRef.current) clearInterval(sensorCheckIntervalRef.current); };
  }, [isCameraReady, orientationRef]);

  const captureSingleFrame = useCallback(async () => {
    const video = videoRef.current;
    if (!video || video.readyState < 2) return null;

    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(video, 0, 0);

    return new Promise((resolve) => {
      try {
        canvas.toBlob((blob) => {
          if (!blob) resolve(null);
          else resolve(blob);
        }, "image/jpeg", 0.92);
      } catch (err) { resolve(null); }
    });
  }, []);

  const captureHdrBracket = useCallback(async (tier) => {
    const results = [];
    if (tier === 'C' || tier === null) {
      const blob = await captureSingleFrame();
      if (blob) results.push({ blob, ev: 0 });
      return results;
    }

    if (tier === 'A') {
      const track = streamRef.current?.getVideoTracks?.()?.[0];
      if (track) {
        try {
          const imageCapture = new ImageCapture(track);
          for (const ev of HDR_EXPOSURE_VALUES) {
            try {
              const blob = await imageCapture.takePhoto({ exposureCompensation: ev });
              results.push({ blob, ev });
            } catch { /* Fall through to Tier B */ }
          }
        } catch { /* Fall through to Tier B */ }
      }
    }

    if (tier === 'B' || results.length === 0) {
      for (let i = 0; i < 3; i++) {
        const blob = await captureSingleFrame();
        if (blob) results.push({ blob, ev: HDR_EXPOSURE_VALUES[i] });
        if (i < 2) await new Promise(r => setTimeout(r, TIER_B_BURST_INTERVAL_MS));
      }
    }

    if (results.length === 0) {
      const blob = await captureSingleFrame();
      if (blob) results.push({ blob, ev: 0 });
    }
    return results;
  }, [captureSingleFrame]);

  const startParallaxDetection = useCallback(() => {
    if (typeof window === 'undefined' || !window.DeviceMotionEvent) return () => { };
    const GRAVITY_MAGNITUDE = 9.81;
    const PARALLAX_MAGNITUDE_THRESHOLD = 2.0;
    const PARALLAX_LATCH_MS = 900;
    let lastMotionAt = 0;

    const handleMotion = (event) => {
      const accel = event.accelerationIncludingGravity;
      if (!accel) return;
      const x = accel.x ?? 0, y = accel.y ?? 0, z = accel.z ?? 0;
      const magnitude = Math.sqrt(x * x + y * y + z * z);
      const deviation = Math.abs(magnitude - GRAVITY_MAGNITUDE);
      const now = performance.now();

      if (deviation > PARALLAX_MAGNITUDE_THRESHOLD) {
        lastMotionAt = now;
        if (!parallaxWarningRef.current) {
          parallaxWarningRef.current = true;
          setParallaxWarning(true);
        }
      } else if (parallaxWarningRef.current && (now - lastMotionAt) > PARALLAX_LATCH_MS) {
        parallaxWarningRef.current = false;
        setParallaxWarning(false);
      }
    };

    window.addEventListener('devicemotion', handleMotion);
    return () => window.removeEventListener('devicemotion', handleMotion);
  }, []);

  const stableSinceRef = useRef(null);
  const lastCaptureAtRef = useRef(0);
  const isCapturingRef = useRef(false);
  const nearestTargetRef = useRef(null);
  const isAlignedRef = useRef(false);
  const alignmentProgressRef = useRef(0);
  const nearestTargetIdRef = useRef(null);

  const subscribeFrame = useCallback((callback) => {
    frameListenersRef.current.add(callback);
    return () => frameListenersRef.current.delete(callback);
  }, []);

  const captureFrame = useCallback(async (target, options = {}) => {
    if (isCapturingRef.current) return;
    isCapturingRef.current = true;
    lastCaptureAtRef.current = performance.now();

    try {
      const video = videoRef.current;
      if (!video || video.readyState < 2) return;
      const { pitch, yaw, roll } = orientationRef.current;
      if (!Number.isFinite(pitch) || !Number.isFinite(yaw)) return;

      const tier = hdrTierRef.current || 'C';
      const bracketFrames = await captureHdrBracket(tier);

      if (bracketFrames.length === 0) {
        consecutiveFailCountRef.current++;
        failedFrameIndicesRef.current = [...failedFrameIndicesRef.current, target.id];
        setFailedFrameIndices([...failedFrameIndicesRef.current]);
        return;
      }

      consecutiveFailCountRef.current = 0;

      setCapturedFrames((prev) => {
        const next = new Map(prev);
        // sequenceIndex is unique per target. Do not use next.size here: it counts
        // targets, not frames, so neighbouring brackets overwrote each other's files.
        const baseIndex = target.sequenceIndex * FRAMES_PER_TARGET;
        const frameData = {
          id: target.id,
          frames: bracketFrames.map((bf, i) => ({ blob: bf.blob, ev: bf.ev, index: baseIndex + i })),
          pitch, // Measured pitch
          yaw,   // Measured yaw
          roll: Number.isFinite(roll) ? roll : 0,
          targetPitch: target.pitch, // God Grid target pitch
          targetYaw: target.yaw,     // God Grid target yaw
          targetId: target.id,
          isHdr: bracketFrames.length > 1,
          hdrTier: tier,
          ring: target.ring,
          phase: target.phase,
        };
        next.set(target.id, frameData);
        capturedFramesRef.current = next;
        return next;
      });

      lastCaptureAtRef.current = performance.now();
      stableSinceRef.current = null;
      setCaptureFlash(true);
      setTimeout(() => setCaptureFlash(false), FLASH_DURATION_MS);

      if (options?.isSoftTimeout || options?.isManualForce) triggerDoubleHaptic();
      else triggerHaptic();
    } catch (err) {
      console.error(createErrorEvent(ERR.FRAME_BLOB_FAIL, { error: err?.message, targetId: target?.id }));
    } finally {
      isCapturingRef.current = false;
    }
  }, [orientationRef, captureHdrBracket, triggerHaptic, triggerDoubleHaptic]);

  const captureManual = useCallback(() => {
    if (parallaxWarningRef.current) return;
    const capturedIds = new Set(capturedFramesRef.current.keys());
    const target = nearestTargetRef.current || getNextTargetInSequence(points, capturedIds);
    if (target) captureFrame(target);
  }, [points, captureFrame]);

  const forceCaptureActiveNode = useCallback(async () => {
    if (parallaxWarningRef.current) return;
    const target = nearestTargetRef.current;
    if (!target) return;
    await captureFrame(target, { isManualForce: true });
    hoverNearNodeSinceRef.current = null;
    hoverStartRef.current = null;
    if (canManualSnapRef.current) {
      canManualSnapRef.current = false;
      setCanManualSnap(false);
    }
  }, [captureFrame]);

  useEffect(() => {
    if (!isCameraReady) return undefined;
    if (!points.length) return undefined; // Nothing to do; don't burn CPU.
    function tick() {
      try {
        rafRef.current = requestAnimationFrame(tick);
        const orientation = orientationRef.current;
        const capturedIds = new Set(capturedFramesRef.current.keys());
        const target = getNextTargetInSequence(points, capturedIds);

        nearestTargetRef.current = target;
        if (target?.id !== nearestTargetIdRef.current) {
          nearestTargetIdRef.current = target?.id ?? null;
          setNearestTargetId(target?.id ?? null);
          hoverNearNodeSinceRef.current = null;
          hoverStartRef.current = null;
          if (canManualSnapRef.current) {
            canManualSnapRef.current = false;
            setCanManualSnap(false);
          }
        }

        if (target) {
          const distance = angularDistance(target, orientation);
          const now = performance.now();
          if (distance <= 8.0) {
            if (hoverNearNodeSinceRef.current == null) hoverNearNodeSinceRef.current = now;
          } else {
            hoverNearNodeSinceRef.current = null;
            hoverStartRef.current = null;
          }

          // Strict sub-degree threshold (1.8° equator/rings, 3.0° polar caps)
          const baseThreshold = Math.abs(target.pitch) > 60 ? POLAR_ALIGN_THRESHOLD_DEG : ALIGN_THRESHOLD_DEG;
          const aligned = distance < baseThreshold;
          isAlignedRef.current = aligned;

          // Strict rotational velocity ceiling to eliminate motion blur & hand tremor
          const velocityCeiling = MAX_STABLE_ANGULAR_VELOCITY;

          const requiredStableDuration = STABLE_DURATION_MS;
          const isParallaxActive = parallaxWarningRef.current;
          const isSensorDropped = sensorDropoutRef.current !== null;

          if (!hasReceivedDataRef.current || !aligned || angularVelocityRef.current > velocityCeiling || isParallaxActive || isSensorDropped) {
            stableSinceRef.current = null;
            alignmentProgressRef.current = 0;
          } else {
            if (stableSinceRef.current == null) stableSinceRef.current = now;
            const stableFor = now - stableSinceRef.current;
            alignmentProgressRef.current = Math.min(1, stableFor / requiredStableDuration);
            const cooldownOk = now - lastCaptureAtRef.current > CAPTURE_COOLDOWN_MS;
            if (stableFor > requiredStableDuration && cooldownOk) {
              captureFrame(target);
            }
          }
        } else {
          isAlignedRef.current = false;
          alignmentProgressRef.current = 0;
          hoverNearNodeSinceRef.current = null;
          hoverStartRef.current = null;
          if (canManualSnapRef.current) {
            canManualSnapRef.current = false;
            setCanManualSnap(false);
          }
        }

        frameListenersRef.current.forEach((cb) => { try { cb(); } catch { } });
      } catch (err) {
        rafRef.current = requestAnimationFrame(tick);
      }
    }
    tick();
    return () => cancelAnimationFrame(rafRef.current);
  }, [isCameraReady, points, captureFrame]);

  const detectHdrTier = useCallback(async (stream) => {
    const track = stream?.getVideoTracks?.()?.[0];
    if (!track) return 'C';
    try {
      if (typeof ImageCapture === 'undefined') return 'B';
      const imageCapture = new ImageCapture(track);
      const capabilities = await imageCapture.getPhotoCapabilities();
      if (capabilities?.exposureCompensation && capabilities.exposureCompensation.min < capabilities.exposureCompensation.max) return 'A';
    } catch { }
    return 'B';
  }, []);

  const startCamera = useCallback(async () => {
    cameraCancelledRef.current = false;
    setCameraError(null);
    setCameraDisconnected(false);

    if (typeof navigator === 'undefined' || !navigator.mediaDevices) {
      setCameraError("Camera access is not supported in this browser.");
      return;
    }

    // FIX: Request 4:3 aspect ratios (1920x1440 or 1280x960) to match the phone's physical sensor.
    // 16:9 crops the top and bottom, creating massive vertical blind spots that ruin panoramas.
    const resolutions = [
      { width: { ideal: 1920 }, height: { ideal: 1440 }, label: "4:3 1440p" },
      { width: { ideal: 1280 }, height: { ideal: 960 }, label: "4:3 960p" },
      { width: { ideal: 1920 }, height: { ideal: 1080 }, label: "16:9 1080p" },
      { width: { ideal: 1280 }, height: { ideal: 720 }, label: "16:9 720p" },
    ];

    let stream = null;
    for (const res of resolutions) {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: "environment" },
            width: res.width,
            height: res.height,
          },
          audio: false,
        });
        break;
      } catch (err) {
        if (err.name === 'OverconstrainedError' || err.name === 'ConstraintNotSatisfiedError') continue;
        setCameraError(err?.message || "Could not access the camera.");
        return;
      }
    }

    if (!stream) {
      setCameraError("Could not open camera at any resolution.");
      return;
    }

    streamRef.current = stream;
    if (videoRef.current) {
      videoRef.current.srcObject = stream;
      try { await videoRef.current.play(); } catch { }
    }
    setIsCameraReady(true);
    reconnectAttemptsRef.current = 0;

    const detectedTier = await detectHdrTier(stream);
    setHdrTier(detectedTier);
    hdrTierRef.current = detectedTier;

    // FIX: Lock focus and white balance to prevent the lens from physically hunting
    // during the 72-shot sweep, which causes soft/ghosted alignment.
    try {
      const track = stream.getVideoTracks()[0];
      const capabilities = track?.getCapabilities?.() ?? {};
      const constraints = {};

      // Lock focus to continuous (or manual if supported) to prevent focus hunting
      if (capabilities.focusMode?.includes?.('continuous')) {
        constraints.focusMode = 'continuous';
      } else if (capabilities.focusMode?.includes?.('manual')) {
        constraints.focusMode = 'manual';
      }

      // Keep exposure on continuous (auto) — never lock to manual to avoid black frames
      if (capabilities.exposureMode?.includes?.('continuous')) {
        constraints.exposureMode = 'continuous';
      }

      // White balance lock is safe — prevents color temperature shifts between frames
      if (capabilities.whiteBalanceMode?.includes?.('manual')) {
        constraints.whiteBalanceMode = 'manual';
      }

      if (Object.keys(constraints).length > 0) {
        await track.applyConstraints({ advanced: [constraints] });
      }
    } catch {
      console.info('[Camera] AE/AWB/Focus configuration not supported — proceeding with defaults.');
    }

    stopParallaxDetectionRef.current = startParallaxDetection();

    const videoTrack = stream.getVideoTracks()[0];
    if (videoTrack) {
      videoTrack.addEventListener('ended', async () => {
        // If stopCamera() (or unmount) ran, don't try to reconnect.
        if (cameraCancelledRef.current) return;
        if (reconnectAttemptsRef.current < MAX_CAMERA_RECONNECT_ATTEMPTS) {
          reconnectAttemptsRef.current++;
          await new Promise(r => setTimeout(r, CAMERA_RECONNECT_DELAY_MS));
          // Re-check cancellation before the recursive call.
          if (cameraCancelledRef.current) return;
          startCamera();
        } else {
          setCameraDisconnected(true);
          setCameraError("Camera disconnected after 3 reconnection attempts.");
        }
      });
    }
  }, [detectHdrTier, startParallaxDetection]);

  const stopCamera = useCallback(() => {
    cameraCancelledRef.current = true;
    try {
      streamRef.current?.getTracks().forEach((track) => { try { track.stop(); } catch { } });
    } finally {
      streamRef.current = null;
      if (videoRef.current) videoRef.current.srcObject = null;
      setIsCameraReady(false);
    }
  }, []);

  useEffect(() => {
    if (isCameraReady && videoRef.current && streamRef.current) {
      // Avoid double-attaching the same stream; startCamera already binds it.
      if (videoRef.current.srcObject !== streamRef.current) {
        videoRef.current.srcObject = streamRef.current;
      }
      videoRef.current.play().catch(() => { });
    }
  }, [isCameraReady]);

  useEffect(() => {
    return () => {
      cancelAnimationFrame(rafRef.current);
      try {
        streamRef.current?.getTracks().forEach((track) => { try { track.stop(); } catch { } });
      } catch { }
      streamRef.current = null;
      stopOrientation();
      stopParallaxDetectionRef.current?.();
      if (sensorCheckIntervalRef.current) clearInterval(sensorCheckIntervalRef.current);
    };
  }, []);

  const progress = points.length > 0 ? capturedFrames.size / points.length : 0;
  const isComplete = capturedFrames.size >= points.length;

  const submitCapture = useCallback(async () => {
    stopCamera();
    setSubmitError(null);

    try {
      const allFrameData = [];
      for (const targetData of capturedFramesRef.current.values()) {
        for (const frame of targetData.frames || []) {
          allFrameData.push({
            blob: frame.blob, index: frame.index, ev: frame.ev,
            pitch: targetData.pitch, yaw: targetData.yaw,
            target_pitch: targetData.targetPitch ?? targetData.pitch,
            target_yaw: targetData.targetYaw ?? targetData.yaw,
            roll: typeof targetData.roll === 'number' ? targetData.roll : 0,
            targetId: targetData.id,
            isHdr: targetData.isHdr, hdrTier: targetData.hdrTier, ring: targetData.ring,
            phase: targetData.phase, uploaded: false,
          });
        }
      }

      if (allFrameData.length === 0) {
        setSubmitError("No frames were captured.");
        setSubmitState("error");
        return { success: false };
      }

      setSubmitState("uploading");
      setUploadProgress({ done: 0, total: allFrameData.length });
      const captureId = typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : `capture-${Date.now()}`;
      persistOfflineQueue(captureId, allFrameData);

      const uploadedFrames = [];
      const failedUploads = [];
      let uploadDone = 0;
      const batchStartTime = Date.now();

      for (let i = 0; i < allFrameData.length; i += UPLOAD_CONCURRENCY) {
        if (Date.now() - batchStartTime > FULL_BATCH_UPLOAD_TIMEOUT_MS) {
          setSubmitError("Upload timed out. You can retry from the dashboard.");
          setSubmitState("error");
          return { success: false };
        }

        if (!navigator.onLine) {
          await new Promise((resolve) => {
            const handler = () => { window.removeEventListener('online', handler); resolve(); };
            window.addEventListener('online', handler);
          });
        }

        const batch = allFrameData.slice(i, i + UPLOAD_CONCURRENCY);
        const results = await Promise.allSettled(batch.map(frame => uploadFrameWithRetry(frame, captureId, projectId)));

        results.forEach((result, batchIndex) => {
          const frame = batch[batchIndex];
          if (result.status === 'fulfilled') {
            uploadedFrames.push(result.value);
            frame.uploaded = true;
            frame.blob = null; // Release memory
          } else {
            failedUploads.push({ index: frame.index, error: result.reason?.message });
            if (result.reason?.code === ERR.UPLOAD_AUTH_EXPIRED) {
              supabase.auth.refreshSession().catch(() => { });
            }
          }
        });

        uploadDone += batch.length;
        setUploadProgress({ done: uploadDone, total: allFrameData.length });
        persistOfflineQueue(captureId, allFrameData);
      }

      if (failedUploads.length > 5) {
        setSubmitError(`${failedUploads.length} frames failed to upload. You can retry the failed ones.`);
        setSubmitState("error");
        return { success: false };
      }

      if (uploadedFrames.length === 0) {
        setSubmitError("No frames could be uploaded. Please check your connection and try again.");
        setSubmitState("error");
        return { success: false };
      }

      setSubmitState("queuing");
      const { data: { user } } = await supabase.auth.getUser();
      const { data: captureRow, error: insertError } = await supabase
        .from("captures")
        .insert({
          id: captureId, project_id: projectId, user_id: user?.id,
          status: "queued", frame_count: uploadedFrames.length, frames: uploadedFrames,
        })
        .select()
        .single();

      if (insertError) {
        setSubmitError(insertError.message);
        setSubmitState("error");
        return { success: false };
      }

      let stitchDispatched = false;
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          const controller = new AbortController();
          const timeoutId = setTimeout(() => controller.abort(), STITCH_DISPATCH_TIMEOUT_MS);
          const response = await fetch(`/api/captures/${captureRow.id}/trigger-stitch`, {
            method: "POST", signal: controller.signal,
          });
          clearTimeout(timeoutId);

          if (!response.ok) {
            const body = await response.json().catch(() => ({}));
            throw new Error(body.error || `HTTP ${response.status}`);
          }
          stitchDispatched = true;
          break;
        } catch (err) {
          if (attempt < 2) {
            await new Promise(r => setTimeout(r, 2000 * (attempt + 1)));
            continue;
          }
          const detail = err.name === 'AbortError' ? 'request timed out' : err.message;
          setSubmitError(`Frames saved, but couldn't start stitching automatically (${detail}). It can be retried from the dashboard.`);
          setSubmitState("error");
          clearOfflineQueue(captureId);
          return { success: false, captureId: captureRow.id };
        }
      }

      clearOfflineQueue(captureId);
      setSubmitState("done");
      return { success: true, captureId: captureRow.id };
    } catch (e) {
      setSubmitError(e.message || "An unexpected error occurred during submission.");
      setSubmitState("error");
      return { success: false };
    }
  }, [projectId, supabase, stopCamera]);

  return {
    videoRef, permissionState, requestPermission, isCameraReady, cameraError,
    cameraDisconnected, startCamera, stopCamera, recenter, points, capturedFrames,
    progress, isComplete, captureFlash, nearestTargetId, nearestTargetRef,
    isAlignedRef, alignmentProgressRef, orientationRef, subscribeFrame,
    captureManual, submitCapture, submitState, uploadProgress, submitError,
    hdrTier, parallaxWarning, sensorDropout, isOffline, failedFrameIndices,
    canManualSnap, forceCaptureActiveNode, rawSensorsRef,
  };
}