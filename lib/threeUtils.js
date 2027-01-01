/**
 * lib/threeUtils.js
 *
 * Coordinate-transform utilities shared by the 360° viewer and the admin
 * hotspot editor. Everything in this file is pure (no side effects, no
 * Three.js scene/renderer access) so it can be unit-tested in isolation and
 * safely imported into both client and server bundles.
 *
 * Convention
 * ----------
 * The panorama sphere is built with `SphereGeometry(radius, ...)` and then
 * scaled -1 on X so the camera (sitting at the origin) sees the texture on
 * the *inside* of the sphere. We describe any point on that sphere with two
 * angles, matching the classic Three.js equirectangular-panorama convention:
 *
 *   pitch  — elevation, -90° (straight down) to +90° (straight up)
 *   yaw    — azimuth, -180° to +180°, measured around the Y axis
 *
 * `sphericalToCartesian` and `pointToSpherical` are exact inverses of one
 * another, which guarantees that a hotspot placed via a raycast hit will
 * re-project to the same screen location the admin clicked.
 */

import * as THREE from "three";

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

/**
 * Clamp a number between [min, max].
 * @param {number} value
 * @param {number} min
 * @param {number} max
 * @returns {number}
 */
export function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

/**
 * Convert a 3D point that lies on (or along the direction of) the panorama
 * sphere into spherical { pitch, yaw } degrees. Radius-agnostic — the point
 * is normalized internally, so this works whether it came from a raycast
 * hit at radius 500 or a unit direction vector.
 *
 * @param {THREE.Vector3} point
 * @returns {{ pitch: number, yaw: number }}
 */
export function pointToSpherical(point) {
  if (!point || point.lengthSq() === 0) {
    return { pitch: 0, yaw: 0 };
  }

  const direction = point.clone().normalize();

  // Angle from the +Y axis (0 at the north pole, PI at the south pole).
  const phi = Math.acos(clamp(direction.y, -1, 1));
  // Azimuth around the Y axis.
  const theta = Math.atan2(direction.z, direction.x);

  const pitch = clamp(90 - phi * RAD2DEG, -90, 90);

  let yaw = theta * RAD2DEG;
  // Normalize into (-180, 180].
  yaw = ((yaw + 180) % 360 + 360) % 360 - 180;

  return { pitch, yaw };
}

/**
 * Convert spherical { pitch, yaw } degrees back into a 3D Cartesian point on
 * a sphere of the given radius. Exact inverse of `pointToSpherical`.
 *
 * @param {number} pitch  Degrees, -90..90.
 * @param {number} yaw    Degrees, -180..180.
 * @param {number} [radius=500]
 * @returns {THREE.Vector3}
 */
export function sphericalToCartesian(pitch, yaw, radius = 500) {
  const clampedPitch = clamp(pitch, -90, 90);
  const phi = (90 - clampedPitch) * DEG2RAD;
  const theta = yaw * DEG2RAD;

  const x = radius * Math.sin(phi) * Math.cos(theta);
  const y = radius * Math.cos(phi);
  const z = radius * Math.sin(phi) * Math.sin(theta);

  return new THREE.Vector3(x, y, z);
}

/**
 * In-place version of sphericalToCartesian that writes into an existing
 * Vector3 instead of allocating a new one. Use this in 60fps render loops
 * to avoid GC pressure.
 *
 * @param {number} pitch
 * @param {number} yaw
 * @param {number} radius
 * @param {THREE.Vector3} target — pre-allocated vector to write into
 * @returns {THREE.Vector3} the same target vector (for chaining)
 */
export function sphericalToCartesianInto(pitch, yaw, radius, target) {
  const clampedPitch = clamp(pitch, -90, 90);
  const phi = (90 - clampedPitch) * DEG2RAD;
  const theta = yaw * DEG2RAD;

  target.x = radius * Math.sin(phi) * Math.cos(theta);
  target.y = radius * Math.cos(phi);
  target.z = radius * Math.sin(phi) * Math.sin(theta);

  return target;
}

/**
 * Project a 3D world-space vector to 2D CSS pixel coordinates for the given
 * camera and viewport size. Also reports whether the point is currently in
 * front of the camera and within the visible frustum, so callers can hide
 * hotspot DOM elements that are behind the viewer.
 *
 * @param {THREE.Vector3} vector       World-space position to project.
 * @param {THREE.Camera} camera        Camera currently rendering the scene.
 * @param {number} width               Viewport/container width in CSS px.
 * @param {number} height              Viewport/container height in CSS px.
 * @returns {{ x: number, y: number, visible: boolean }}
 */
export function projectToScreen(vector, camera, width, height) {
  if (!vector || !camera || width <= 0 || height <= 0) {
    return { x: 0, y: 0, visible: false };
  }

  // View-space Z tells us if the point is in front of (< 0) or behind
  // (> 0) the camera — Three.js cameras look down their local -Z axis.
  const viewSpace = vector.clone().applyMatrix4(camera.matrixWorldInverse);
  const behindCamera = viewSpace.z > 0;

  const ndc = vector.clone().project(camera);

  const x = (ndc.x * 0.5 + 0.5) * width;
  const y = (-ndc.y * 0.5 + 0.5) * height;

  const withinFrustum =
    ndc.x >= -1 && ndc.x <= 1 && ndc.y >= -1 && ndc.y <= 1;

  return {
    x,
    y,
    visible: !behindCamera && withinFrustum,
  };
}

/**
 * Convenience helper: project a hotspot described by { pitch, yaw } straight
 * to screen coordinates, without the caller needing to manually chain
 * `sphericalToCartesian` + `projectToScreen`.
 *
 * @param {number} pitch
 * @param {number} yaw
 * @param {THREE.Camera} camera
 * @param {number} width
 * @param {number} height
 * @param {number} [radius=500]
 * @returns {{ x: number, y: number, visible: boolean }}
 */
export function projectHotspot(pitch, yaw, camera, width, height, radius = 500) {
  const point = sphericalToCartesian(pitch, yaw, radius);
  return projectToScreen(point, camera, width, height);
}

/**
 * Shortest-path angular difference between two yaw values in degrees,
 * correctly handling the -180/180 wraparound. Useful for smoothly
 * interpolating camera yaw toward a hotspot without spinning the long way
 * around.
 *
 * @param {number} from
 * @param {number} to
 * @returns {number}
 */
export function shortestYawDelta(from, to) {
  let delta = (to - from) % 360;
  if (delta > 180) delta -= 360;
  if (delta < -180) delta += 360;
  return delta;
}