"use client";

import { useCallback, useRef, useState } from "react";
import * as THREE from "three";
import { pointToSpherical, shortestYawDelta } from "@/lib/threeUtils";

// One-time correction: DeviceOrientationEvent's (alpha, beta, gamma) describe
// the *device's* orientation in a Z-up world (alpha rotates around the axis
// pointing away from the earth). Our app's world is Y-up (see
// lib/threeUtils.js — pitch=90 means +Y). Q1 performs exactly that Z-up →
// Y-up change of basis, and simultaneously re-anchors "forward" to point out
// the back of the phone (where the rear camera lens is) rather than out the
// top of the screen. This is the same construction three.js's classic
// DeviceOrientationControls example used — standard, well-tested math, not
// something made for this app.
const Q1 = new THREE.Quaternion(-Math.sqrt(0.5), 0, 0, Math.sqrt(0.5));
const ZEE = new THREE.Vector3(0, 0, 1);
const FORWARD = new THREE.Vector3(0, 0, -1);

const _euler = new THREE.Euler();
const _quaternion = new THREE.Quaternion();
const _screenQuat = new THREE.Quaternion();
const _forward = new THREE.Vector3();
const _up = new THREE.Vector3();

/**
 * Convert a raw deviceorientation reading into { pitch, yaw } using the
 * exact same convention as `sphericalToCartesian` / `pointToSpherical` in
 * lib/threeUtils.js. This is what guarantees a hotspot placed later on the
 * stitched panorama, and a capture point aimed at during shooting, mean the
 * same physical direction. Reuses scratch objects — the returned object is
 * a fresh plain { pitch, yaw }, safe to store, but callers should not hold
 * onto internal THREE objects from this module.
 */
function orientationToPitchYawRoll(alpha, beta, gamma, screenAngleDeg) {
  // Reject non-finite raw sensor values before they poison the quaternion.
  if (!Number.isFinite(alpha) || !Number.isFinite(beta) || !Number.isFinite(gamma)) {
    return null; // caller should skip this reading
  }

  _euler.set(
    THREE.MathUtils.degToRad(beta),
    THREE.MathUtils.degToRad(alpha),
    THREE.MathUtils.degToRad(-gamma),
    "YXZ"
  );
  _quaternion.setFromEuler(_euler);
  _quaternion.multiply(Q1);
  _quaternion.multiply(
    _screenQuat.setFromAxisAngle(ZEE, -THREE.MathUtils.degToRad(screenAngleDeg ?? 0))
  );

  // Forward vector → pitch and yaw (unchanged from before)
  _forward.copy(FORWARD).applyQuaternion(_quaternion);
  const result = pointToSpherical(_forward);

  // Final safety net: reject NaN/Infinity from numeric edge cases.
  if (!Number.isFinite(result.pitch) || !Number.isFinite(result.yaw)) {
    return null;
  }

  // Roll: angle between the camera's current "up" projection and world up,
  // projected onto the plane perpendicular to the forward vector.
  // This gives the actual twist of the phone around its own optical axis.
  _up.set(0, 1, 0).applyQuaternion(_quaternion); // camera's local +Y in world space

  // Project world-up (0,1,0) and camera-up onto the plane perpendicular to forward.
  const fx = _forward.x, fy = _forward.y, fz = _forward.z;
  // Component of world-up perpendicular to forward:
  // worldUpPerp = worldUp - (worldUp·forward)*forward = (0,1,0) - fy * forward
  const wpx = -fx * fy, wpy = 1.0 - fy * fy, wpz = -fz * fy;
  const wpLen = Math.sqrt(wpx * wpx + wpy * wpy + wpz * wpz);
  // Component of camera-up perpendicular to forward:
  const upDotF = _up.x * fx + _up.y * fy + _up.z * fz;
  const cpx = _up.x - upDotF * fx;
  const cpy = _up.y - upDotF * fy;
  const cpz = _up.z - upDotF * fz;
  const cpLen = Math.sqrt(cpx * cpx + cpy * cpy + cpz * cpz);

  let roll = 0;
  if (wpLen > 1e-6 && cpLen > 1e-6) {
    const dot = (wpx * cpx + wpy * cpy + wpz * cpz) / (wpLen * cpLen);
    const clampedDot = Math.max(-1, Math.min(1, dot));
    roll = Math.acos(clampedDot) * THREE.MathUtils.RAD2DEG;
    // Determine sign via cross product with the forward axis
    const crossX = wpy * cpz - wpz * cpy;
    const crossY = wpz * cpx - wpx * cpz;
    const crossZ = wpx * cpy - wpy * cpx;
    const sign = crossX * fx + crossY * fy + crossZ * fz;
    if (sign < 0) roll = -roll;
  }

  if (!Number.isFinite(roll)) roll = 0;

  return { pitch: result.pitch, yaw: result.yaw, roll };
}

function getScreenAngle() {
  if (typeof screen !== "undefined" && screen.orientation) {
    return screen.orientation.angle ?? 0;
  }
  // Deprecated fallback for older browsers without screen.orientation.
  return typeof window !== "undefined" && typeof window.orientation === "number"
    ? window.orientation
    : 0;
}

/**
 * useDeviceOrientation
 * ---------------------
 * Exposes the phone's current pointing direction as a *ref* (not React
 * state) — deviceorientation can fire dozens of times per second, and
 * re-rendering React on every tick would be wasteful and janky on
 * lower-end phones. Consumers that need the live value inside an
 * animation-frame loop (as `useGuidedCapture` does) read
 * `orientationRef.current` / `angularVelocityRef.current` directly — the
 * same pattern `usePanoramaEngine` uses for camera state.
 */
export function useDeviceOrientation() {
  const [permissionState, setPermissionState] = useState("unknown"); // unknown | granted | denied | unsupported

  const orientationRef = useRef({ pitch: 0, yaw: 0, roll: 0 });
  const angularVelocityRef = useRef(0);
  const rawSensorsRef = useRef({ alpha: 0, beta: 0, gamma: 0 });
  const lastReadingRef = useRef(null); // { pitch, yaw, roll, t }
  const listenerCleanupRef = useRef(null);
  // Flips to true the first time a real deviceorientation event is processed.
  // Consumers use this to guard against acting on the default {0,0} orientation.
  const hasReceivedDataRef = useRef(false);
  // Offset to re-anchor yaw=0 to wherever the phone was facing when recenter() was called.
  const yawOffsetRef = useRef(0);

  const attachListener = useCallback(() => {
    if (listenerCleanupRef.current || typeof window === "undefined") return;

    function handleOrientation(event) {
      if (event.alpha == null || event.beta == null || event.gamma == null) return;
      
      rawSensorsRef.current = { alpha: event.alpha, beta: event.beta, gamma: event.gamma };

      const converted = orientationToPitchYawRoll(
        event.alpha,
        event.beta,
        event.gamma,
        getScreenAngle()
      );
      // Null means the reading was corrupt (NaN/Infinity) — skip it entirely.
      if (!converted) return;

      const { pitch: rawPitch, yaw: rawYawUnwrapped, roll: rawRoll } = converted;

      // Re-anchor yaw relative to user's initial heading when capture started
      const rawYaw = ((rawYawUnwrapped - yawOffsetRef.current + 540) % 360) - 180;

      const now = performance.now();
      const isFirstReading = !hasReceivedDataRef.current;
      hasReceivedDataRef.current = true;

      // Low-pass filter the POSITION itself before differentiating. Raw
      // per-event pitch/yaw carry real sensor jitter (the compass-derived
      // alpha component especially — easily 0.1-0.5deg indoors near metal
      // or electronics) that's harmless by itself, but differentiating it
      // directly against a tiny event-to-event dt amplifies that jitter into
      // an apparent angular velocity of tens of deg/s even while the phone
      // is physically still. Smoothing the signal first (properly, via
      // shortestYawDelta for yaw's wraparound) keeps the *derivative* clean
      // instead of trying to compensate for noise after the fact.
      let pitch, yaw, roll;
      if (isFirstReading) {
        pitch = rawPitch;
        yaw = rawYaw;
        roll = rawRoll;
      } else {
        const prev = orientationRef.current;
        const POSITION_SMOOTHING = 0.25; // weight given to each new raw sample
        pitch = prev.pitch + POSITION_SMOOTHING * (rawPitch - prev.pitch);
        yaw = ((prev.yaw + POSITION_SMOOTHING * shortestYawDelta(prev.yaw, rawYaw) + 540) % 360) - 180;
        // Roll smoothing: simple EMA (no wraparound needed for small tilts)
        roll = prev.roll + POSITION_SMOOTHING * (rawRoll - prev.roll);
      }

      const last = lastReadingRef.current;
      if (last) {
        // Floor dt a little higher than before (~1/120s) — on top of position
        // smoothing, this caps how much any single very-fast-fired event pair
        // can amplify a residual difference.
        const dt = Math.max((now - last.t) / 1000, 1 / 120);
        const dPitch = pitch - last.pitch;
        const dYaw = shortestYawDelta(last.yaw, yaw); // shortest wraparound delta
        const instantVelocity = Math.hypot(dPitch, dYaw) / dt;
        // Exponential Moving Average filter to smooth micro-tremors
        angularVelocityRef.current = angularVelocityRef.current * 0.7 + instantVelocity * 0.3;
      }
      lastReadingRef.current = { pitch, yaw, roll, t: now };
      orientationRef.current = { pitch, yaw, roll };
    }

    window.addEventListener("deviceorientation", handleOrientation, true);
    listenerCleanupRef.current = () => {
      window.removeEventListener("deviceorientation", handleOrientation, true);
      listenerCleanupRef.current = null;
    };
  }, []);

  /** Must be called from within a user gesture handler (e.g. a button click). */
  const requestPermission = useCallback(async () => {
    if (typeof DeviceOrientationEvent === "undefined") {
      setPermissionState("unsupported");
      return "unsupported";
    }

    if (typeof DeviceOrientationEvent.requestPermission === "function") {
      try {
        const result = await DeviceOrientationEvent.requestPermission();
        // iOS returns the literal string "granted" only on success and "denied" on
        // explicit denial. On prompt dismissal the promise can resolve with
        // undefined — treat that as "denied" but keep it distinguishable from
        // a real explicit denial in the UI if needed.
        switch (result) {
          case "granted":
            setPermissionState("granted");
            attachListener();
            return "granted";
          case "denied":
            setPermissionState("denied");
            return "denied";
          default:
            setPermissionState("denied");
            return "denied";
        }
      } catch {
        setPermissionState("denied");
        return "denied";
      }
    }

    // Android / older browsers: no explicit permission gate.
    setPermissionState("granted");
    attachListener();
    return "granted";
    // attachListener is stable via its own useCallback with [] deps,
    // so we don't need it (or any other value) in this dep list.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const recenter = useCallback(() => {
    if (lastReadingRef.current) {
      // Re-anchor current pointing direction as yaw = 0
      yawOffsetRef.current = ((yawOffsetRef.current + lastReadingRef.current.yaw + 540) % 360) - 180;
      lastReadingRef.current.yaw = 0;
      orientationRef.current = { ...orientationRef.current, yaw: 0 };
    }
  }, []);

  const stop = useCallback(() => {
    listenerCleanupRef.current?.();
  }, []);

  return { permissionState, requestPermission, orientationRef, angularVelocityRef, hasReceivedDataRef, recenter, stop, rawSensorsRef };
}