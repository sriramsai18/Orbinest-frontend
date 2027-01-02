/**
 * lib/captureGrid.js
 *
 * Where to point the phone. 53 photos in five rings cover the whole room:
 *
 *   ring      height   photos
 *   middle       0°      18
 *   upper      +45°      12
 *   ceiling    +80°       5
 *   lower      -45°      12
 *   floor      -80°       6
 *
 * The ceiling and floor rings see past the poles, so no straight-up or
 * straight-down photo is needed. Pitch grows upwards and yaw to the right,
 * both in degrees. The stitcher uses the same directions.
 */

const DEG2RAD = Math.PI / 180;

/** Assumed field of view of a phone held upright, in degrees. */
export const ASSUMED_HORIZONTAL_FOV_DEG = 50;
export const ASSUMED_VERTICAL_FOV_DEG = 65;

export const CAPTURE_RINGS = [
  { ring: "middle", pitch: 0, count: 18 },
  { ring: "upper", pitch: 45, count: 12 },
  { ring: "ceiling", pitch: 80, count: 5 },
  { ring: "lower", pitch: -45, count: 12 },
  { ring: "floor", pitch: -80, count: 6 },
];

/**
 * @typedef {Object} CapturePoint
 * @property {string} id             For example "middle-0".
 * @property {number} pitch          Degrees, -90 to 90.
 * @property {number} yaw            Degrees, -180 to 180. 0 is where the capture started.
 * @property {number} sequenceIndex  Order of shooting, and the number in the photo's file name.
 * @property {string} ring
 */

/** @returns {CapturePoint[]} the 53 points, in shooting order */
export function generateCaptureGrid() {
  const points = CAPTURE_RINGS.flatMap(({ ring, pitch, count }) =>
    Array.from({ length: count }, (_, i) => ({ id: `${ring}-${i}`, ring, pitch, yaw: (((i * 360) / count + 180) % 360) - 180 })));
  return points.map((point, sequenceIndex) => ({ ...point, sequenceIndex }));
}

/**
 * The next point to shoot: the nearest open one in the first unfinished ring.
 * Turning to the nearest keeps people moving one way round, whichever way they start.
 *
 * @param {CapturePoint[]} points
 * @param {{ has: (id: string) => boolean }} captured
 * @param {{ pitch: number, yaw: number }} [aim]  Where the phone points now.
 * @returns {CapturePoint | null}
 */
export function getNextTarget(points, captured, aim) {
  const first = points.find((point) => !captured.has(point.id));
  if (!first || !aim) return first || null;
  let best = first, distance = Infinity;
  for (const point of points) {
    if (point.ring !== first.ring || captured.has(point.id)) continue;
    const d = angularDistance(point, aim);
    if (d < distance) { best = point; distance = d; }
  }
  return best;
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
