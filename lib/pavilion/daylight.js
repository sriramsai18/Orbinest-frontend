// No three.js import here: the home page needs this file before the 3D code arrives.
const RAD = Math.PI / 180;
const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const mix = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };

/**
 * Where the sun stands over Hyderabad (17.4° N) on 21 December.
 * `hour` is clock time, IST. Azimuth is clockwise from north, in degrees.
 */
export function solar(hour) {
  const H = (hour - 0.23 - 12) * 15 * RAD, lat = 17.385 * RAD, dec = -23.44 * RAD;
  const el = Math.asin(Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(H));
  const az = Math.atan2(-Math.cos(dec) * Math.sin(H), Math.sin(dec) * Math.cos(lat) - Math.cos(dec) * Math.cos(H) * Math.sin(lat));
  return { azimuth: (az / RAD + 360) % 360, elevation: el / RAD };
}

/** Sets `target` (a Vector3) to the unit vector towards the sun. North is -z, east is +x. */
export function sunDirection(hour, target) {
  const { azimuth, elevation } = solar(hour), a = azimuth * RAD, e = elevation * RAD;
  return target.set(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e));
}

/** 5600 K in the open day, falling to 3200 K as the sun gets low in the evening. */
export function kelvin(hour) {
  const t = clamp((solar(hour).elevation - 3) / 12);
  return Math.round(mix(3200, 5600, t ** 0.7) / 50) * 50;
}

const LOW = [1, 0.58, 0.26], HIGH = [1, 0.91, 0.8]; // linear light colours at 3200 K and 5600 K
const gain = (elevation) => 1 + 2.6 * Math.max(0, 1 - Math.max(0, elevation) / 26) ** 1.5; // the exposure change a photographer would make

/** Everything that changes with the time of day, in the units the light was baked in. */
export function daylight(hour) {
  const { elevation: e } = solar(hour);
  const t = clamp((e - 2) / 22) ** 0.7, g = gain(e);
  const color = LOW.map((v, i) => mix(v, HIGH[i], t));
  const sun = 15 * clamp((e + 2) / 16, 0.12, 1) ** 0.6 * g ** 0.3;
  const sky = mix(0.14, 1, clamp(e / 46) ** 0.62) * g;
  // Bounced sunlight was baked at three times of day; blend between them.
  const keys = [8.5, 12.5, 16.75], bounce = [0, 0, 0];
  if (hour <= keys[0]) bounce[0] = 1;
  else if (hour >= keys[2]) bounce[2] = 1;
  else { const i = hour < keys[1] ? 0 : 1, k = (hour - keys[i]) / (keys[i + 1] - keys[i]); bounce[i] = 1 - k; bounce[i + 1] = k; }
  return { elevation: e, sun, sky, color: { r: color[0], g: color[1], b: color[2] }, bounce: bounce.map((b) => (b * sun) / 10), evening: 1 - clamp((e - 2) / 14) };
}

export function clock(hour) {
  const m = Math.round((hour * 60) / 5) * 5, h = Math.floor(m / 60);
  return `${String(((h + 11) % 12) + 1).padStart(2, "0")}:${String(m % 60).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}
