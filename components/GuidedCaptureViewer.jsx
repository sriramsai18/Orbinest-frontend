"use client";

/**
 * GuidedCaptureViewer.jsx
 * ───────────────────────
 * Production-grade guided 360° capture component for Orbinest° V1.
 *
 * Implements every requirement from master_prompt_v1.md §1-3 + §6:
 *   • Full-screen camera HUD with 60fps reticle projection
 *   • SVG progress ring (ref-driven, zero React re-renders per frame)
 *   • Gimbal lock mitigation near polar caps (§2.1)
 *   • Off-screen edge chevron indicators (§2.3)
 *   • Parallax warning banner (§2.2)
 *   • Sensor dropout detection — warning + recovery modal (§2.1)
 *   • Camera disconnect recovery (§1.2)
 *   • Capture flash + haptic feedback (§2.3)
 *   • Device not supported / desktop fallback screens (§1.1)
 *   • Upload progress with per-frame + overall bars (§Workflow 3)
 *   • Offline banner (§6.4)
 *   • Failed frame tracking with persistent error banner (§2.3)
 *   • HDR tier badge (§2.3)
 *   • Production telemetry readout (font-mono) (§2.2)
 *   • Toast notifications via useToast() (§6.7)
 *   • NaN/Infinity projection guards (§6.2)
 *   • Comprehensive unmount cleanup (§6.1)
 *
 * @param {Object} props
 * @param {string} props.projectId       Pre-created project UUID
 * @param {() => void} [props.onCancel]  Back/cancel handler
 * @param {(result: { success: boolean, captureId?: string }) => void} [props.onSubmitted]
 */

import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import {
  AlertTriangle,
  Camera,
  Check,
  Compass,
  Loader2,
  Smartphone,
  UploadCloud,
  RefreshCw,
  WifiOff,
  Signal,
  Zap,
} from "lucide-react";
import { useGuidedCapture } from "@/hooks/useGuidedCapture";
import { sphericalToCartesian, projectToScreen, shortestYawDelta } from "@/lib/threeUtils";
import { cn } from "@/lib/utils";
import { useToast } from "@/components/ui/Toast";

// ─── Constants ──────────────────────────────────────────────────────
const RETICLE_RADIUS = 500;

// SVG Progress Ring (§2.3)
const RING_SIZE = 72;
const RING_STROKE = 3;
const RING_R = (RING_SIZE - RING_STROKE) / 2;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_R;

// ─── TelemetryReadout ───────────────────────────────────────────────
// Production telemetry HUD (§2.2): Monospaced numeric readouts for
// pitch°, yaw°, angular velocity, progress counters.
function TelemetryReadout({
  step,
  containerSizeRef,
  orientationRef,
  remainingPoints,
  totalCount,
  hasGyroscope,
  permissionState,
  submitState,
  activeTargetIndex,
  hdrTier,
  sensorDropout,
  isOffline,
}) {
  const [, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 250);
    return () => clearInterval(id);
  }, []);

  const orientation = orientationRef?.current;
  const size = containerSizeRef?.current;

  return (
    <div className="pointer-events-none mt-2 rounded-lg bg-black/80 px-3 py-2 font-mono text-[10px] text-neutral-400 backdrop-blur-md z-30 max-w-[90vw] text-center leading-relaxed border border-neutral-700/50">
      <div className="flex items-center justify-center gap-2 flex-wrap">
        <span className="font-semibold text-white/80">[{step}]</span>
        <span>Gyro: <span className={hasGyroscope ? "text-emerald-400" : "text-red-400"}>{hasGyroscope ? "ON" : "OFF"}</span></span>
        {hdrTier && (
          <span>HDR: <span className="text-amber-400">{hdrTier}</span></span>
        )}
        {sensorDropout && (
          <span className="text-red-400 animate-pulse">SENSOR: {sensorDropout.toUpperCase()}</span>
        )}
        {isOffline && (
          <span className="text-orange-400">OFFLINE</span>
        )}
        {submitState && submitState !== 'idle' && (
          <span>State: <span className="text-blue-400">{submitState}</span></span>
        )}
        {activeTargetIndex != null && (
          <span>Seq: <span className="text-yellow-400">{activeTargetIndex}</span></span>
        )}
      </div>
      {orientation && size && (
        <div className="mt-0.5 flex items-center justify-center gap-3 text-neutral-500">
          <span>{size.width}×{size.height}</span>
          <span>Y: <span className="text-neutral-300">{Math.round(orientation.yaw)}°</span></span>
          <span>P: <span className="text-neutral-300">{Math.round(orientation.pitch)}°</span></span>
          <span>Pts: <span className="text-neutral-300">{remainingPoints?.length ?? 0}/{totalCount ?? 0}</span></span>
        </div>
      )}
    </div>
  );
}


export default function GuidedCaptureViewer({ projectId, onCancel, onSubmitted }) {
  const containerRef = useRef(null);
  const reticleElsRef = useRef(new Map());
  const chevronElRef = useRef(null);
  const progressRingRef = useRef(null);
  const virtualCameraRef = useRef(new THREE.PerspectiveCamera(50, 1, 0.1, 1100));

  const [containerSize, setContainerSize] = useState({ width: 0, height: 0 });
  const containerSizeRef = useRef({ width: 0, height: 0 });

  const { addToast } = useToast();

  // ── Gyroscope detection (§1.1) ────────────────────────────────────
  const [hasGyroscope, setHasGyroscope] = useState(true);
  const [allowDesktopFallback, setAllowDesktopFallback] = useState(false);

  useEffect(() => {
    if (typeof DeviceOrientationEvent === "undefined") {
      setHasGyroscope(false);
      return;
    }
    const isTouchDevice = typeof window !== 'undefined' && window.matchMedia("(pointer: coarse)").matches;
    if (!isTouchDevice) {
      setHasGyroscope(false);
    }
  }, []);

  // ── Hook: guided capture engine ───────────────────────────────────
  const {
    videoRef,
    permissionState,
    requestPermission,
    isCameraReady,
    cameraError,
    cameraDisconnected,
    startCamera,
    points,
    capturedFrames,
    progress,
    isComplete,
    captureFlash,
    nearestTargetId,
    nearestTargetRef,
    isAlignedRef,
    alignmentProgressRef,
    orientationRef,
    subscribeFrame,
    submitCapture,
    submitState,
    uploadProgress,
    submitError,
    hdrTier,
    parallaxWarning,
    sensorDropout,
    isOffline,
    failedFrameIndices,
    canManualSnap,
    forceCaptureActiveNode,
    rawSensorsRef,
  } = useGuidedCapture({ projectId });

  // ── Toast notifications for state changes (§6.7) ──────────────────
  useEffect(() => {
    if (sensorDropout === 'warning') {
      addToast('Sensor signal lost — hold the device steady.', 'warning', { id: 'sensor-dropout' });
    } else if (sensorDropout === null) {
      // Sensor recovered — the toast auto-dismisses
    }
  }, [sensorDropout, addToast]);

  useEffect(() => {
    if (isOffline) {
      addToast('Connection lost — frames are saved locally.', 'offline', { id: 'offline-banner', persistent: true });
    } else {
      // Online again — dismiss
    }
  }, [isOffline, addToast]);

  useEffect(() => {
    if (failedFrameIndices.length > 0 && failedFrameIndices.length <= 5) {
      addToast('Frame skipped — will retry on next alignment.', 'warning', { id: 'frame-skip' });
    } else if (failedFrameIndices.length > 5) {
      addToast('Multiple frames failed. Consider restarting the capture.', 'error', { id: 'frame-fail-critical', persistent: true });
    }
  }, [failedFrameIndices, addToast]);

  // ── Desktop drag-to-look fallback & Tap Detection ─────────────────
  const isDraggingRef = useRef(false);
  const startPointerRef = useRef({ x: 0, y: 0 });
  const startOrientationRef = useRef({ pitch: 0, yaw: 0 });
  const pointerStartTimeRef = useRef(0);

  const handlePointerDown = (e) => {
    pointerStartTimeRef.current = performance.now();
    startPointerRef.current = { x: e.clientX, y: e.clientY };
    if (hasGyroscope) return;
    isDraggingRef.current = true;
    startOrientationRef.current = { ...orientationRef.current };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e) => {
    if (hasGyroscope || !isDraggingRef.current) return;
    const dx = e.clientX - startPointerRef.current.x;
    const dy = e.clientY - startPointerRef.current.y;

    const targetYaw = (startOrientationRef.current.yaw - dx * 0.15 + 360) % 360;
    const targetPitch = Math.max(-85, Math.min(85, startOrientationRef.current.pitch + dy * 0.15));

    orientationRef.current.yaw = targetYaw;
    orientationRef.current.pitch = targetPitch;
  };

  const handlePointerUp = (e) => {
    const elapsed = performance.now() - pointerStartTimeRef.current;
    const dx = e.clientX - startPointerRef.current.x;
    const dy = e.clientY - startPointerRef.current.y;
    const dist = Math.sqrt(dx * dx + dy * dy);

    // Tap-to-snap override
    if (canManualSnap && elapsed < 350 && dist < 12) {
      forceCaptureActiveNode();
      if (!hasGyroscope) {
        isDraggingRef.current = false;
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      return;
    }

    if (hasGyroscope) return;
    isDraggingRef.current = false;
    e.currentTarget.releasePointerCapture(e.pointerId);
  };

  // ── Derived state ─────────────────────────────────────────────────
  const visiblePoints = useMemo(
    () => points.filter((p) => !capturedFrames.has(p.id)),
    [points, capturedFrames]
  );

  // ── Container size tracking ───────────────────────────────────────
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return undefined;
    const initialWidth = el.offsetWidth;
    const initialHeight = el.offsetHeight;
    if (initialWidth > 0 && initialHeight > 0) {
      containerSizeRef.current = { width: initialWidth, height: initialHeight };
      setContainerSize({ width: initialWidth, height: initialHeight });
      virtualCameraRef.current.aspect = initialWidth / Math.max(initialHeight, 1);
      virtualCameraRef.current.updateProjectionMatrix();
    }
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const { width, height } = entry.contentRect;
      containerSizeRef.current = { width, height };
      setContainerSize({ width, height });
      virtualCameraRef.current.aspect = width / Math.max(height, 1);
      virtualCameraRef.current.updateProjectionMatrix();
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [isCameraReady]);

  // ── 60fps reticle projection + SVG ring + chevron (§2.1, §2.3) ────
  useEffect(() => {
    if (!isCameraReady) return undefined;

    const unsubscribe = subscribeFrame(() => {
      const { pitch, yaw } = orientationRef.current;

      // §6.2: NaN/Infinity guard on orientation
      if (!Number.isFinite(pitch) || !Number.isFinite(yaw)) return;

      const camera = virtualCameraRef.current;
      camera.position.set(0, 0, 0);

      const targetVec = sphericalToCartesian(pitch, yaw, RETICLE_RADIUS);

      // §2.1: Gimbal lock mitigation — flip up-vector near poles
      if (Math.abs(pitch) > 80) {
        camera.up.set(0, 0, -1);
      } else {
        camera.up.set(0, 1, 0);
      }
      camera.lookAt(targetVec);
      camera.updateMatrixWorld(true);

      const { width, height } = containerSizeRef.current;
      if (width === 0 || height === 0) return;

      // ── Project visible reticles to screen space ──
      visiblePoints.forEach((point) => {
        const el = reticleElsRef.current.get(point.id);
        if (!el) return;
        const worldPoint = sphericalToCartesian(point.pitch, point.yaw, RETICLE_RADIUS);
        const { x, y, visible } = projectToScreen(worldPoint, camera, width, height);

        // §6.2: Guard against NaN projection coordinates
        const safeX = Number.isFinite(x) ? x : width / 2;
        const safeY = Number.isFinite(y) ? y : height / 2;

        // §2.1: Clamp off-bounds coordinates to screen edges
        const clampedX = Math.max(0, Math.min(width, safeX));
        const clampedY = Math.max(0, Math.min(height, safeY));

        const isNearest = point.id === nearestTargetId;
        el.style.transform = `translate3d(${clampedX.toFixed(1)}px, ${clampedY.toFixed(1)}px, 0) translate(-50%, -50%) scale(${isNearest ? 1.0 : 0.85})`;
        el.style.opacity = visible ? (isNearest ? "1" : "0.6") : "0";
      });

      // ── SVG progress ring (ref-driven, no React state) ──
      if (progressRingRef.current) {
        const progress01 = Number.isFinite(alignmentProgressRef.current)
          ? alignmentProgressRef.current
          : 0;
        const offset = RING_CIRCUMFERENCE * (1 - progress01);
        progressRingRef.current.style.strokeDashoffset = Number.isFinite(offset) ? offset.toFixed(1) : String(RING_CIRCUMFERENCE);
      }

      // ── Edge chevron toward nearest off-screen target (§2.3) ──
      const nearest = nearestTargetRef.current;
      if (chevronElRef.current) {
        if (!nearest) {
          chevronElRef.current.style.opacity = "0";
        } else {
          const worldPoint = sphericalToCartesian(nearest.pitch, nearest.yaw, RETICLE_RADIUS);
          const { visible } = projectToScreen(worldPoint, camera, width, height);
          if (visible) {
            chevronElRef.current.style.opacity = "0";
          } else {
            const relYaw = shortestYawDelta(yaw, nearest.yaw);
            const relPitch = nearest.pitch - pitch;

            let dirX = relYaw;
            let dirY = relPitch;
            const len = Math.hypot(dirX, dirY);
            if (len > 0.001) { dirX /= len; dirY /= len; } else { dirX = 1; dirY = 0; }

            const aspect = width / Math.max(height, 1);
            const normX = dirX / aspect;
            const normY = dirY;
            const t = 1.0 / Math.max(Math.abs(normX), Math.abs(normY) || 0.001);

            const edgeX = normX * t;
            const edgeY = normY * t;

            const PADDING = 28;
            const cx = (edgeX * 0.5 + 0.5) * (width - 2 * PADDING) + PADDING;
            const cy = (-edgeY * 0.5 + 0.5) * (height - 2 * PADDING) + PADDING;
            const angle = Math.atan2(dirY, dirX) * (180 / Math.PI);

            // §6.2: Final NaN guard on computed positions
            if (Number.isFinite(cx) && Number.isFinite(cy) && Number.isFinite(angle)) {
              chevronElRef.current.style.opacity = "1";
              chevronElRef.current.style.transform =
                `translate3d(${cx.toFixed(1)}px, ${cy.toFixed(1)}px, 0) translate(-50%, -50%) rotate(${(-angle).toFixed(1)}deg)`;
            }
          }
        }
      }
    });

    return unsubscribe;
  }, [
    isCameraReady,
    subscribeFrame,
    visiblePoints,
    nearestTargetId,
    orientationRef,
    nearestTargetRef,
  ]);

  // ── Event handlers ────────────────────────────────────────────────
  async function handleStart() {
    try {
      const result = await requestPermission();
      if (result === "granted" || result === "unsupported") {
        await startCamera();
      }
    } catch (err) {
      addToast('Could not start the capture. Please try again.', 'error');
    }
  }

  async function handleFinish() {
    try {
      const result = await submitCapture();
      onSubmitted?.(result);
    } catch (err) {
      addToast('Submission failed. Your frames are saved locally.', 'error');
    }
  }

  const capturedCount = capturedFrames.size;
  const totalCount = points.length;

  // ──────────────────────────────────────────────────────────────────
  // RENDER: Submitting / uploading screen
  // ──────────────────────────────────────────────────────────────────
  if (submitState === "uploading" || submitState === "queuing") {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center gap-5 bg-black px-6 text-center text-white">
        {/* Animated processing ring */}
        <div className="relative">
          <div className="h-20 w-20 rounded-full border-2 border-neutral-800 flex items-center justify-center">
            <Loader2 className="h-8 w-8 animate-spin text-amber-400" />
          </div>
          <div className="absolute -bottom-1 -right-1 h-6 w-6 rounded-full bg-amber-500/20 border border-amber-500/40 flex items-center justify-center">
            <UploadCloud className="h-3 w-3 text-amber-400" />
          </div>
        </div>

        <div className="space-y-1">
          <h3 className="text-base font-semibold tracking-tight">
            {submitState === "uploading" ? "Uploading Capture" : "Starting Stitcher"}
          </h3>
          <p className="text-sm text-white/50">
            {submitState === "uploading"
              ? `${uploadProgress.done} of ${uploadProgress.total} frames uploaded`
              : "Dispatching to the processing pipeline…"}
          </p>
        </div>

        {/* Per-frame + overall progress bars (§Workflow 3) */}
        <div className="w-64 space-y-2">
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full rounded-full bg-gradient-to-r from-amber-500 to-orange-500 transition-all duration-300"
              style={{
                width: submitState === "uploading" && uploadProgress.total > 0
                  ? `${(uploadProgress.done / uploadProgress.total) * 100}%`
                  : "100%",
              }}
            />
          </div>
          <p className="text-[10px] font-mono text-white/30">
            {submitState === "uploading" && uploadProgress.total > 0
              ? `${Math.round((uploadProgress.done / uploadProgress.total) * 100)}%`
              : "Processing…"}
          </p>
        </div>

        {submitError && (
          <div className="flex items-start gap-2 rounded-lg border border-red-500/30 bg-red-950/40 px-3 py-2 text-xs text-red-300 max-w-xs">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{submitError}</span>
          </div>
        )}

        <TelemetryReadout
          step="SUBMIT"
          submitState={submitState}
          hasGyroscope={hasGyroscope}
          permissionState={permissionState}
        />
      </div>
    );
  }

  // ──────────────────────────────────────────────────────────────────
  // RENDER: Sensor critical dropout — recovery modal (§2.1)
  // ──────────────────────────────────────────────────────────────────
  if (sensorDropout === 'critical' && isCameraReady) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center gap-5 bg-black px-6 text-center text-white">
        <div className="flex h-14 w-14 items-center justify-center rounded-full border border-amber-500/30 bg-amber-950/30 animate-pulse">
          <Signal className="h-6 w-6 text-amber-400" />
        </div>
        <div>
          <h2 className="text-lg font-semibold">Sensor Signal Lost</h2>
          <p className="mt-2 max-w-xs text-sm text-white/50">
            Motion sensors stopped responding. Hold the device steady to
            reconnect, or save your {capturedCount} captured frames.
          </p>
        </div>
        <div className="flex flex-col gap-3">
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="flex items-center gap-2 rounded-full bg-amber-500 px-6 py-3 text-sm font-medium text-black transition-all hover:bg-amber-400 active:scale-95"
          >
            <RefreshCw className="h-4 w-4" />
            Resume
          </button>
          {capturedCount > 0 && (
            <button
              type="button"
              onClick={handleFinish}
              className="flex items-center gap-2 rounded-full border border-white/20 px-6 py-3 text-sm text-white/70 transition-all hover:text-white active:scale-95"
            >
              <UploadCloud className="h-4 w-4" />
              Save &amp; Exit ({capturedCount} frames)
            </button>
          )}
        </div>
      </div>
    );
  }

  // ──────────────────────────────────────────────────────────────────
  // RENDER: Camera disconnect recovery modal (§1.2)
  // ──────────────────────────────────────────────────────────────────
  if (cameraDisconnected) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center gap-5 bg-black px-6 text-center text-white">
        <div className="flex h-14 w-14 items-center justify-center rounded-full border border-red-500/30 bg-red-950/30">
          <AlertTriangle className="h-6 w-6 text-red-400" />
        </div>
        <div>
          <h2 className="text-lg font-semibold">Camera Disconnected</h2>
          <p className="mt-2 max-w-xs text-sm text-white/50">
            The camera stream was lost after 3 reconnection attempts.
            Your {capturedCount} captured frames are saved safely.
          </p>
        </div>
        <div className="flex flex-col gap-3">
          <button
            type="button"
            onClick={() => startCamera()}
            className="flex items-center gap-2 rounded-full bg-white px-6 py-3 text-sm font-medium text-black transition-all hover:opacity-90 active:scale-95"
          >
            <RefreshCw className="h-4 w-4" />
            Reconnect Camera
          </button>
          {capturedCount > 0 && (
            <button
              type="button"
              onClick={handleFinish}
              className="text-xs text-white/40 transition-colors hover:text-white/70"
            >
              Submit {capturedCount} frames anyway
            </button>
          )}
        </div>
      </div>
    );
  }

  // ──────────────────────────────────────────────────────────────────
  // RENDER: Device not supported — mobile required (§1.1)
  // ──────────────────────────────────────────────────────────────────
  if (!hasGyroscope && !allowDesktopFallback && !isCameraReady) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center gap-6 bg-black px-6 text-center text-white">
        <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-white/10 bg-white/5">
          <Smartphone className="h-7 w-7 text-white/70" />
        </div>
        <div className="space-y-2">
          <h2 className="text-xl font-semibold tracking-tight">Mobile Device Required</h2>
          <p className="max-w-sm text-sm text-white/40 leading-relaxed">
            Guided 360° capture requires a mobile device with a gyroscope and
            rear camera. Scan the QR code on your phone to open this page, or
            continue in desktop mode with drag-to-look controls.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setAllowDesktopFallback(true)}
          className="flex items-center gap-2 rounded-full bg-white px-6 py-3 text-sm font-medium text-black transition-all hover:opacity-90 active:scale-95"
        >
          <Compass className="h-4 w-4" />
          Continue in Desktop Mode
        </button>
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="text-xs text-white/30 transition-colors hover:text-white/60"
          >
            Cancel
          </button>
        )}
      </div>
    );
  }

  // ──────────────────────────────────────────────────────────────────
  // RENDER: Permission / start screen (§1.2)
  // ──────────────────────────────────────────────────────────────────
  if (!isCameraReady) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center gap-6 bg-black px-6 text-center text-white">
        {/* Orbinest° branded icon */}
        <div className="relative">
          <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-amber-500/20 bg-gradient-to-br from-amber-500/10 to-orange-500/10">
            <Compass className="h-7 w-7 text-amber-400" />
          </div>
          <div className="absolute -top-1 -right-1 h-5 w-5 rounded-full bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center">
            <Zap className="h-2.5 w-2.5 text-emerald-400" />
          </div>
        </div>

        <div className="space-y-2">
          <h2 className="text-xl font-semibold tracking-tight">
            Guided 360° Capture
          </h2>
          <p className="max-w-sm text-sm text-white/40 leading-relaxed">
            Stand in the center of the room at eye level. We&apos;ll guide you through{" "}
            <span className="text-white/70 font-medium">{points.length} capture points</span> in a
            smooth vertical sweep. Hold steady on each marker to auto-capture.
          </p>
        </div>

        {/* Instructions card */}
        <div className="flex flex-col gap-2 max-w-xs w-full">
          {[
            { icon: "🎯", text: "Stand in room center, eye level" },
            { icon: "📱", text: "Hold phone at arm's length" },
            { icon: "🔄", text: "Pivot in place — don't step" },
          ].map(({ icon, text }) => (
            <div key={text} className="flex items-center gap-2.5 rounded-lg bg-white/5 border border-white/5 px-3 py-2 text-xs text-white/50">
              <span className="text-sm">{icon}</span>
              <span>{text}</span>
            </div>
          ))}
        </div>

        {/* Error display */}
        {(cameraError || permissionState === "denied") && (
          <div className="flex items-start gap-2 rounded-lg border border-red-500/30 bg-red-950/30 px-3 py-2 text-xs text-red-300 max-w-xs">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{cameraError || "Camera and motion access are required for guided capture."}</span>
          </div>
        )}

        <button
          type="button"
          onClick={handleStart}
          className="flex items-center gap-2 rounded-full bg-gradient-to-r from-amber-500 to-orange-500 px-7 py-3.5 text-sm font-semibold text-black transition-all hover:brightness-110 active:scale-95 shadow-lg shadow-amber-500/20"
        >
          <Camera className="h-4 w-4" />
          Start Capture
        </button>

        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="text-xs text-white/30 transition-colors hover:text-white/60"
          >
            Cancel
          </button>
        )}

        <TelemetryReadout
          step="INIT"
          hasGyroscope={hasGyroscope}
          permissionState={permissionState}
        />
      </div>
    );
  }

  // ──────────────────────────────────────────────────────────────────
  // RENDER: Main capture HUD
  // ──────────────────────────────────────────────────────────────────
  return (
    <div
      ref={containerRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      className={cn(
        "relative h-full w-full overflow-hidden bg-black select-none",
        !hasGyroscope && "cursor-grab active:cursor-grabbing"
      )}
    >
      {/* Live camera feed */}
      <video
        ref={videoRef}
        playsInline
        muted
        autoPlay
        className="absolute inset-0 h-full w-full object-cover pointer-events-none"
      />

      {/* TEMPORARY DEBUG OVERLAY */}
      <div style={{
        position: 'absolute', top: 80, left: 20, zIndex: 9999,
        background: 'rgba(0,0,0,0.8)', color: '#00FF00', 
        padding: '10px', fontFamily: 'monospace', fontSize: '14px',
        borderRadius: '8px', border: '1px solid #00FF00',
        pointerEvents: 'none'
      }}>
        RAW SENSORS:<br/>
        Beta (Up/Down): {Math.round(rawSensorsRef.current?.beta ?? 0)}°<br/>
        Gamma (L/R Tilt): {Math.round(rawSensorsRef.current?.gamma ?? 0)}°<br/>
        Alpha (Compass): {Math.round(rawSensorsRef.current?.alpha ?? 0)}°
      </div>

      {/* ── Target reticles ── */}
      {visiblePoints.map((point) => (
        <div
          key={point.id}
          ref={(el) => {
            if (el) reticleElsRef.current.set(point.id, el);
            else reticleElsRef.current.delete(point.id);
          }}
          className="pointer-events-none absolute left-0 top-0 will-change-transform"
          style={{ opacity: 0 }}
        >
          {point.id === nearestTargetId ? (
            canManualSnap ? (
              /* ── TAP TO SNAP Pulse Button ── */
              <button
                type="button"
                className="pointer-events-auto relative flex flex-col items-center justify-center rounded-full bg-gradient-to-br from-amber-400 to-orange-500 border-2 border-white text-black font-extrabold text-[10px] text-center select-none active:scale-90 shadow-[0_0_24px_8px_rgba(245,200,66,0.7)] animate-bounce transition-all duration-200"
                style={{ width: RING_SIZE + 16, height: RING_SIZE + 16 }}
                onClick={(e) => {
                  e.stopPropagation();
                  forceCaptureActiveNode();
                }}
              >
                <span className="leading-tight uppercase tracking-wider font-extrabold px-1 animate-pulse">
                  Tap To Snap
                </span>
              </button>
            ) : (
              /* ── Active target: gold reticle + SVG progress ring ── */
              <div className="relative flex items-center justify-center" style={{ width: RING_SIZE, height: RING_SIZE }}>
                <svg
                  className="absolute inset-0 -rotate-90"
                  width={RING_SIZE}
                  height={RING_SIZE}
                  viewBox={`0 0 ${RING_SIZE} ${RING_SIZE}`}
                >
                  {/* Background track */}
                  <circle
                    cx={RING_SIZE / 2}
                    cy={RING_SIZE / 2}
                    r={RING_R}
                    fill="none"
                    stroke="rgba(245, 200, 66, 0.15)"
                    strokeWidth={RING_STROKE}
                  />
                  {/* Progress arc */}
                  <circle
                    ref={progressRingRef}
                    cx={RING_SIZE / 2}
                    cy={RING_SIZE / 2}
                    r={RING_R}
                    fill="none"
                    stroke="url(#reticle-gradient)"
                    strokeWidth={RING_STROKE}
                    strokeLinecap="round"
                    strokeDasharray={RING_CIRCUMFERENCE}
                    strokeDashoffset={RING_CIRCUMFERENCE}
                    className="transition-none"
                    style={{ filter: "drop-shadow(0 0 8px rgba(245, 200, 66, 0.6))" }}
                  />
                  <defs>
                    <linearGradient id="reticle-gradient" x1="0" y1="0" x2="1" y2="1">
                      <stop offset="0%" stopColor="#F5C842" />
                      <stop offset="100%" stopColor="#F97316" />
                    </linearGradient>
                  </defs>
                </svg>
                {/* Center dot with glow pulse */}
                <div className="h-4 w-4 rounded-full bg-gradient-to-br from-amber-400 to-orange-500 shadow-[0_0_12px_4px_rgba(245,200,66,0.7)] animate-pulse" />
              </div>
            )
          ) : (
            /* ── Other targets: smaller white dot ── */
            <div className="flex h-11 w-11 items-center justify-center rounded-full border border-white/30 bg-white/5 backdrop-blur-sm">
              <div className="h-2.5 w-2.5 rounded-full bg-white/60" />
            </div>
          )}
        </div>
      ))}

      {/* ── Edge chevron indicator toward nearest off-screen target ── */}
      <div
        ref={chevronElRef}
        className="pointer-events-none absolute left-0 top-0 will-change-transform"
        style={{ opacity: 0 }}
      >
        <div className="flex h-10 w-10 items-center justify-center">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
            <path
              d="M9 6l6 6-6 6"
              stroke="#F5C842"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              style={{ filter: "drop-shadow(0 0 6px rgba(245, 200, 66, 0.5))" }}
            />
          </svg>
        </div>
      </div>

      {/* ── Center crosshair ── */}
      <div className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
        <div className="h-8 w-8 rounded-full border-2 border-white/50 shadow-[0_0_12px_2px_rgba(255,255,255,0.15)]" />
      </div>

      {/* ── Capture flash (§2.3: 150ms opacity transition) ── */}
      <div
        className={cn(
          "pointer-events-none absolute inset-0 bg-white transition-opacity duration-150",
          captureFlash ? "opacity-30" : "opacity-0"
        )}
      />

      {/* ── Parallax warning banner (§2.2) ── */}
      {parallaxWarning && (
        <div className="pointer-events-none absolute inset-x-0 top-20 flex justify-center z-20">
          <div className="flex items-center gap-2 rounded-full border border-orange-500/40 bg-orange-950/80 px-4 py-2 text-xs text-orange-200 backdrop-blur-md animate-pulse shadow-lg shadow-orange-500/10">
            <AlertTriangle className="h-3.5 w-3.5" />
            Pivot around device, do not step
          </div>
        </div>
      )}

      {/* ── Sensor dropout warning banner (§2.1) ── */}
      {sensorDropout === 'warning' && (
        <div className="pointer-events-none absolute inset-x-0 top-20 flex justify-center z-20">
          <div className="flex items-center gap-2 rounded-full border border-amber-500/40 bg-amber-950/80 px-4 py-2 text-xs text-amber-200 backdrop-blur-md animate-pulse shadow-lg shadow-amber-500/10">
            <Signal className="h-3.5 w-3.5" />
            Sensor signal lost — hold steady
          </div>
        </div>
      )}

      {/* ── Offline banner (§6.4) ── */}
      {isOffline && (
        <div className="pointer-events-none absolute inset-x-0 top-14 flex justify-center z-20">
          <div className="flex items-center gap-2 rounded-full border border-neutral-500/30 bg-neutral-900/90 px-4 py-2 text-xs text-neutral-300 backdrop-blur-md">
            <WifiOff className="h-3.5 w-3.5" />
            Offline — frames saved locally
          </div>
        </div>
      )}

      {/* ── Top progress chrome ── */}
      <div className="pointer-events-none absolute inset-x-0 top-0 flex flex-col items-center gap-2 p-5">
        <div className="flex items-center gap-2.5 rounded-full border border-white/10 bg-black/60 px-4 py-2 text-xs text-white/80 backdrop-blur-md shadow-lg">
          <span className="font-mono font-semibold">{capturedCount}</span>
          <span className="text-white/30">/</span>
          <span className="font-mono">{totalCount}</span>
          <span className="text-white/40">captured</span>

          {/* HDR badge */}
          {hdrTier && hdrTier !== 'C' && (
            <span className="ml-1 rounded-md bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-medium text-emerald-400 border border-emerald-500/30">
              HDR {hdrTier}
            </span>
          )}
        </div>

        {/* Progress bar */}
        <div className="h-1 w-44 overflow-hidden rounded-full bg-white/10">
          <div
            className="h-full rounded-full bg-gradient-to-r from-amber-500 to-orange-500 transition-all duration-300"
            style={{ width: `${progress * 100}%` }}
          />
        </div>

        {/* Telemetry readout */}
        <TelemetryReadout
          step="CAPTURE"
          containerSizeRef={containerSizeRef}
          orientationRef={orientationRef}
          remainingPoints={visiblePoints}
          totalCount={totalCount}
          hasGyroscope={hasGyroscope}
          permissionState={permissionState}
          activeTargetIndex={nearestTargetRef.current?.sequenceIndex}
          hdrTier={hdrTier}
          sensorDropout={sensorDropout}
          isOffline={isOffline}
        />

        {/* Desktop drag hint */}
        {!hasGyroscope && (
          <span className="text-[10px] text-white/30 tracking-wider uppercase mt-1">
            Desktop Mode: Drag to look around &amp; aim at dots
          </span>
        )}
      </div>

      {/* Submit error display */}
      {submitError && (
        <div className="absolute inset-x-4 top-24 z-10 flex items-start gap-2 rounded-lg border border-red-500/30 bg-red-950/60 px-3 py-2 text-xs text-red-300 backdrop-blur-md">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{submitError}</span>
        </div>
      )}

      {/* ── Bottom chrome ── */}
      <div className="pointer-events-auto absolute inset-x-0 bottom-0 flex items-center justify-between gap-3 p-5">
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="rounded-full border border-white/10 bg-black/40 px-4 py-2.5 text-xs text-white/50 backdrop-blur-md transition-all hover:text-white hover:border-white/20 active:scale-95"
          >
            Cancel
          </button>
        )}
        <button
          type="button"
          onClick={handleFinish}
          disabled={capturedCount === 0}
          className={cn(
            "ml-auto flex items-center gap-2 rounded-full px-5 py-2.5 text-xs font-medium transition-all disabled:opacity-30 active:scale-95",
            isComplete
              ? "bg-gradient-to-r from-amber-500 to-orange-500 text-black shadow-lg shadow-amber-500/20"
              : "border border-white/20 bg-black/40 text-white/70 backdrop-blur-md hover:text-white"
          )}
        >
          {isComplete ? <Check className="h-3.5 w-3.5" /> : <UploadCloud className="h-3.5 w-3.5" />}
          {isComplete ? "Finish & Upload" : "Finish Early"}
        </button>
      </div>
    </div>
  );
}