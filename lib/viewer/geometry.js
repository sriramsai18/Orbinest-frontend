export const EYE_HEIGHT = 1.5; // metres
const RAD = Math.PI / 180;

/** Shortest signed turn from one heading to another, in degrees. */
export const turnBetween = (from, to) => ((((to - from) % 360) + 540) % 360) - 180;

/** 4.88 metres -> 16'. Adds inches only when they are not zero. */
export function feet(metres) {
  const inches = Math.round(metres / 0.0254);
  return `${Math.floor(inches / 12)}'${inches % 12 ? ` ${inches % 12}"` : ""}`;
}

/**
 * Doorways of a room as seen from where its photo was taken.
 * The marker sits on the floor just past the doorway. Doorways very close to
 * the camera would put it almost under your feet, so it is kept at least
 * 3.2 m away along the same heading.
 */
export function portalsOf(flat, room) {
  if (!room.camera) return [];
  return (flat.doors || []).flatMap((door) => {
    if (!door.rooms.includes(room.id)) return [];
    const target = flat.rooms.find((r) => r.id === door.rooms.find((id) => id !== room.id));
    if (!target) return [];
    const dx = door.x - room.camera.x, dy = door.y - room.camera.y;
    const distance = Math.max(Math.hypot(dx, dy) + 0.5, 3.2);
    return [{ target, yaw: Math.atan2(dx, dy) / RAD, pitch: -Math.atan(EYE_HEIGHT / distance) / RAD, distance }];
  });
}

/** CSS cubic-bezier(x1, y1, x2, y2) as a function of time 0..1. */
export function bezier(x1, y1, x2, y2) {
  const at = (a, b, t) => 3 * a * t * (1 - t) ** 2 + 3 * b * t * t * (1 - t) + t ** 3;
  return (x) => {
    if (x <= 0 || x >= 1) return Math.min(1, Math.max(0, x));
    let lo = 0, hi = 1;
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2;
      if (at(x1, x2, mid) < x) lo = mid;
      else hi = mid;
    }
    return at(y1, y2, (lo + hi) / 2);
  };
}
