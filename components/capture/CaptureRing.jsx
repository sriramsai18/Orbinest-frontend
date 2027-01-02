"use client";

import { memo } from "react";

const R = 46; // of a 100 x 100 drawing
const RAD = Math.PI / 180;

/** A direction on the sphere, seen from above: straight up is the centre, straight down the rim. */
export function onDisc(pitch, yaw) {
  const r = ((90 - pitch) / 180) * R;
  return [50 + r * Math.sin(yaw * RAD), 50 - r * Math.cos(yaw * RAD)];
}

/**
 * While photos are taken: all 53 points of the room, with the phone's aim on top.
 * While they are stitched: the same 53 dots, moved into a ring that fills up.
 *
 * @param {Object} props
 * @param {import("@/lib/captureGrid").CapturePoint[]} props.points
 * @param {boolean} props.ring         False = map of the room, true = progress ring.
 * @param {(point: Object) => boolean} props.isOn
 * @param {string|null} props.targetId
 * @param {React.Ref} props.aimRef     Moved by the camera screen on every frame.
 * @param {string} props.big           Number in the middle of the ring.
 * @param {string} props.label         Read out by screen readers.
 */
function CaptureRing({ points, ring, isOn, targetId, aimRef, big, label }) {
  return (
    <svg viewBox="0 0 100 100" className="cap-ring" data-ring={ring || undefined} role="img" aria-label={label}>
      {[45, 0, -45, -90].map((pitch) => <circle key={pitch} className="cap-ring-line" cx="50" cy="50" r={((90 - pitch) / 180) * R} />)}
      {points.map((point, i) => {
        const a = ((i + 0.5) / points.length) * 360;
        const [x, y] = ring ? [50 + R * 0.94 * Math.sin(a * RAD), 50 - R * 0.94 * Math.cos(a * RAD)] : onDisc(point.pitch, point.yaw);
        return (
          <g key={point.id} className="cap-dot" data-on={isOn(point, i) || undefined} data-target={(!ring && point.id === targetId) || undefined}
            style={{ transform: `translate(${x.toFixed(2)}px, ${y.toFixed(2)}px)`, transitionDelay: `${i * 9}ms` }}>
            <circle r={ring ? 1.3 : point.id === targetId ? 2 : 1.4} />
          </g>
        );
      })}
      <g ref={aimRef} className="cap-aim"><circle r="4.6" /><path d="M0 -7.4V-4.6M0 7.4V4.6M-7.4 0H-4.6M7.4 0H4.6" /></g>
      <text x="50" y="51" className="cap-ring-number">{big}</text>
    </svg>
  );
}
export default memo(CaptureRing);
