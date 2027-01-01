/**
 * lib/captureGrid.js
 *
 * 72-Point Vertical Sweep Spatial Capture Grid
 * ============================================
 * Generates the set of (pitch, yaw) target directions for a guided 360°
 * spherical panorama capture. Uses a 5-layer spatial pitch distribution
 * with a continuous vertical snake traversal pattern to minimize physical
 * user strain and eliminate capture holes.
 *
 * Per redesign: 72 precisely distributed target points spanning
 * Pitch range: −75° (nadir) to +75° (zenith).
 *
 * Layers:
 * - Zenith (+75°): 9 points (40° apart)
 * - Upper (+35°): 18 points (20° apart)
 * - Equator (0°): 18 points (20° apart)
 * - Lower (-35°): 18 points (20° apart)
 * - Nadir (-75°): 9 points (40° apart, offset by 20°)
 */

const DEG2RAD = Math.PI / 180;

/**
 * Assumed default camera field-of-view for mobile devices (degrees)
 */
export const ASSUMED_HORIZONTAL_FOV_DEG = 65;
export const ASSUMED_VERTICAL_FOV_DEG = 50;

/**
 * @typedef {Object} CapturePoint
 * @property {string}  id            Stable id, e.g. "zenith" or "equator-0".
 * @property {number}  pitch         Degrees, -90..90.
 * @property {number}  yaw           Degrees, -180..180.
 * @property {number}  sequenceIndex Order in the vertical sweep traversal.
 * @property {string}  ring          Human-readable ring label.
 */

/**
 * Generate the 72-point vertical sweep capture grid.
 *
 * @returns {CapturePoint[]}
 */
export function generateCaptureGrid() {
  const points = [];

  // Upper Ring (+35) - 18 points (20° apart)
  for (let i = 0; i < 18; i++) {
    points.push({ id: `upper-${i}`, pitch: 35, yaw: i * 20, ring: "Upper" });
  }

  // Equator (0) - 18 points (20° apart)
  for (let i = 0; i < 18; i++) {
    points.push({ id: `equator-${i}`, pitch: 0, yaw: i * 20, ring: "Equator" });
  }

  // Lower Ring (-35) - 18 points (20° apart)
  for (let i = 0; i < 18; i++) {
    points.push({ id: `lower-${i}`, pitch: -35, yaw: i * 20, ring: "Lower" });
  }

  // Polar Zenith (+75) - 9 points (40° apart)
  for (let i = 0; i < 9; i++) {
    points.push({ id: `zenith-${i}`, pitch: 75, yaw: i * 40, ring: "Zenith" });
  }

  // Polar Nadir (-75) - 9 points (40° apart, offset by 20°)
  for (let i = 0; i < 9; i++) {
    points.push({ id: `nadir-${i}`, pitch: -75, yaw: i * 40 + 20, ring: "Nadir" });
  }

  // Normalize all yaw values to [0, 360) for clean vertical column grouping
  points.forEach((p) => {
    p.yaw = ((p.yaw % 360) + 360) % 360;
  });

  // Group by vertical yaw columns (snapping slightly offset polar rings to nearest 20° slice)
  const groups = {};
  for (const p of points) {
    let columnYaw = Math.round(p.yaw / 20) * 20;
    if (columnYaw >= 360) columnYaw -= 360; // 360 maps to 0

    if (!groups[columnYaw]) groups[columnYaw] = [];
    groups[columnYaw].push(p);
  }

  // Sort yaws ascending (0 to 359)
  const sortedYaws = Object.keys(groups).map(Number).sort((a, b) => a - b);

  const sequence = [];
  let currentPitch = -90; // Start assumption: forces Yaw 0 to be an UPWARD sweep
  let movingUp = true;

  // Stitch vertical columns into a continuous snake pattern
  for (const yaw of sortedYaws) {
    const group = groups[yaw];
    const minP = Math.min(...group.map((p) => p.pitch));
    const maxP = Math.max(...group.map((p) => p.pitch));

    const distToMin = Math.abs(currentPitch - minP);
    const distToMax = Math.abs(currentPitch - maxP);

    let sortAscending;
    if (distToMin < distToMax) {
      sortAscending = true; // Closer to bottom, sweep UP
    } else if (distToMax < distToMin) {
      sortAscending = false; // Closer to top, sweep DOWN
    } else {
      // Tie (e.g. at equator). Maintain current momentum.
      sortAscending = movingUp;
    }

    group.sort((a, b) => (sortAscending ? a.pitch - b.pitch : b.pitch - a.pitch));
    sequence.push(...group);

    currentPitch = group[group.length - 1].pitch;
    if (group.length > 1) {
      movingUp = !sortAscending;
    }
  }

  // Assign sequence index and restore yaw to [-180, 180) for rendering math
  sequence.forEach((p, index) => {
    p.sequenceIndex = index;
    p.yaw = ((((p.yaw + 180) % 360) + 360) % 360) - 180;
  });

  return sequence;
}

/**
 * Returns the next uncaptured target in the rigid traversal sequence.
 *
 * @param {CapturePoint[]} points
 * @param {Set<string>} capturedIds
 * @returns {CapturePoint | null}
 */
export function getNextTargetInSequence(points, capturedIds) {
  if (!Array.isArray(points) || !capturedIds) return null;
  for (const point of points) {
    if (!capturedIds.has(point.id)) {
      return point;
    }
  }
  return null;
}
/**

Returns the shortest signed angular difference from current to target.
Use this in the frontend to prevent the camera guide arrow from spinning
the wrong way when crossing the ±180° antimeridian.
@param {number} current Current yaw in degrees.
@param {number} target Target yaw in degrees.
@returns {number} Shortest signed difference in degrees (-180..180).
*/
export function shortestAngleDifference(current, target) {
  const diff = ((target - current + 540) % 360) - 180;
  return diff < -180 ? diff + 360 : diff;
}
/**

Angular distance (degrees) between two (pitch, yaw) directions on a
unit sphere (great-circle distance).
@param {{ pitch: number, yaw: number }} a
@param {{ pitch: number, yaw: number }} b
@returns {number} Degrees, 0..180.
*/
export function angularDistance(a, b) {
  if (!a || !b || typeof a.pitch !== 'number' || typeof b.pitch !== 'number') return 180;
  const toVec = ({ pitch, yaw }) => {
    const phi = (90 - pitch) * DEG2RAD;
    const theta = (yaw || 0) * DEG2RAD;
    return [
      Math.sin(phi) * Math.cos(theta),
      Math.cos(phi),
      Math.sin(phi) * Math.sin(theta),
    ];
  };
  const [ax, ay, az] = toVec(a);
  const [bx, by, bz] = toVec(b);
  const dot = Math.min(1, Math.max(-1, ax * bx + ay * by + az * bz));
  return Math.acos(dot) / DEG2RAD;
}

/**
 * Returns the exact theoretical God Grid target for a given measured pose.
 * @param {number} pitch
 * @param {number} yaw
 * @returns {{pitch: number, yaw: number, gridId: string}}
 */
export function getGodGridTarget(pitch, yaw) {
  const rings = [-75, -35, 0, 35, 75];
  let closestPitch = rings[0];
  let minDiff = Math.abs(pitch - rings[0]);
  for (const r of rings) {
    const diff = Math.abs(pitch - r);
    if (diff < minDiff) {
      minDiff = diff;
      closestPitch = r;
    }
  }

  let step, offset;
  if (Math.abs(closestPitch) === 75) {
    step = 40;
    offset = closestPitch < 0 ? 20 : 0;
  } else {
    step = 20;
    offset = 0;
  }

  let snappedYaw = Math.round((yaw - offset) / step) * step + offset;
  snappedYaw = ((((snappedYaw + 180) % 360) + 360) % 360) - 180;

  const gridId = `P${closestPitch}_Y${snappedYaw}`;
  return { pitch: closestPitch, yaw: snappedYaw, gridId };
}