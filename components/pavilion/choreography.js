import { smooth } from "@/lib/pavilion/daylight";

/**
 * Camera positions along the scroll, 0..1. Between them the camera follows one
 * smooth curve; `hold` keys are where it comes to rest. 24 mm on a full-frame
 * camera is a 53° vertical field of view.
 */
const KEYS = [
  { t: 0.0, pos: [0, 12.2, 0.02], look: [0, 0, 0], fov: 38, hold: true },
  { t: 0.05, pos: [0, 12.2, 0.02], look: [0, 0, 0], fov: 38, hold: true },
  { t: 0.13, pos: [2.6, 13.6, 6.2], look: [0, 0.7, 0.2], fov: 38 },
  { t: 0.215, pos: [6.6, 9.9, 9.7], look: [0, 0.6, 0], fov: 38 },
  { t: 0.268, pos: [3.1, 4.7, 1.9], look: [-1.3, 0.6, 0.1], fov: 46 },
  { t: 0.325, pos: [3.2, 1.35, -1.5], look: [-1.9, 0.7, 0.55], fov: 53 },
  { t: 0.44, pos: [1.75, 1.05, -0.95], look: [-2.1, 0.55, 0.3], fov: 50 },
  { t: 0.53, pos: [3.25, 1.32, -1.55], look: [-1.9, 0.82, 0.75], fov: 53, hold: true },
  { t: 0.75, pos: [3.25, 1.32, -1.55], look: [-1.9, 0.82, 0.75], fov: 53, hold: true },
  { t: 0.885, pos: [0.1, 1.65, -0.35], look: [-0.857, 1.391, -0.216], fov: 62, hold: true },
  { t: 1.0, pos: [0.1, 1.65, -0.35], look: [-0.857, 1.391, -0.216], fov: 62, hold: true },
];
const flat = KEYS.map((k) => ({ t: k.t, hold: k.hold, v: [...k.pos, ...k.look, k.fov] }));
const slopes = flat.map((k, i) => {
  if (k.hold || !i || i === flat.length - 1) return k.v.map(() => 0);
  const a = flat[i - 1], b = flat[i + 1];
  return k.v.map((_, j) => (b.v[j] - a.v[j]) / (b.t - a.t));
});

export function cameraAt(p, out) {
  let i = 0;
  while (i < flat.length - 2 && p > flat[i + 1].t) i++;
  const a = flat[i], b = flat[i + 1], h = b.t - a.t, s = Math.min(1, Math.max(0, (p - a.t) / h)), s2 = s * s, s3 = s2 * s;
  for (let j = 0; j < 7; j++) out[j] = (2 * s3 - 3 * s2 + 1) * a.v[j] + (s3 - 2 * s2 + s) * h * slopes[i][j] + (-2 * s3 + 3 * s2) * b.v[j] + (s3 - s2) * h * slopes[i + 1][j];
  return out;
}

/**
 * While the opening headline shows, the drawing moves aside for it: to the
 * right on wide screens, up on tall ones.
 * @returns {{ x: number, z: number, back: number, outside: number }} metres to shift, and how much further away to stand
 */
export function framing(p, aspect) {
  const aside = 1 - smooth(0.06, 0.17, p), outside = 1 - smooth(0.17, 0.3, p), wide = aspect > 1.55;
  const tall = Math.min(1, Math.max(0, (1.2 - aspect) / 0.6));
  const fit = 1 + (Math.max(1, 5 / (Math.tan((19 * Math.PI) / 180) * aspect * 12.2)) - 1) * outside;
  return {
    x: wide ? -2.9 * aside : 0,
    z: wide ? 0 : (1.5 + 1.9 * tall) * aside,
    back: (1 + (wide ? 0.14 : 0.14 + Math.min(0.7, 1.14 * (1 - tall))) * aside) * fit,
    outside,
  };
}

/** Where the plan lies on screen before anything moves, so a picture of it can stand in until the 3D starts. */
export function openingPlan(width, height) {
  const { x, z, back } = framing(0, width / height), camera = cameraAt(0, new Array(7));
  const scale = height / 2 / Math.tan((camera[6] * Math.PI) / 360) / (camera[1] * back + 0.02); // pixels for a metre
  return { scale, left: width / 2 - x * scale, top: height / 2 - z * scale };
}

export const wallsAt = (p) => smooth(0.055, 0.2, p);
export const floorAt = (p) => smooth(0.05, 0.14, p);
export const ceilingAt = (p) => smooth(0.303, 0.33, p);
export const pieceAt = (p, start) => smooth(start, start + 0.06, p);
export const hourAt = (p) => 8 + 9.5 * smoothless(0.545, 0.735, p);
export const panoramaAt = (p) => smooth(0.885, 0.93, p);
const smoothless = (a, b, v) => Math.min(1, Math.max(0, (v - a) / (b - a)));
export const shotAt = (p) => (p < 0.25 ? 0 : p < 0.5 ? 1 : p < 0.755 ? 2 : 3);
