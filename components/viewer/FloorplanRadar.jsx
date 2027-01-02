"use client";

import { useMemo } from "react";

const PAD = 0.7; // metres around the plan

/**
 * The live plan. `coneRef` is turned by the viewer on every frame, so the cone
 * follows the camera without re-rendering anything.
 */
export default function FloorplanRadar({ flat, activeId, coneRef, wedgeRef, onSelect }) {
  const plan = useMemo(() => {
    const rooms = flat.rooms.filter((r) => r.rect && r.camera);
    if (rooms.length === 0) return null;
    const left = Math.min(...rooms.map((r) => r.rect.x)), right = Math.max(...rooms.map((r) => r.rect.x + r.rect.w));
    const south = Math.min(...rooms.map((r) => r.rect.y)), north = Math.max(...rooms.map((r) => r.rect.y + r.rect.d));
    return { rooms, box: `${left - PAD} ${-north - PAD} ${right - left + 2 * PAD} ${north - south + 2 * PAD}` };
  }, [flat]);
  if (!plan) return null;
  const active = plan.rooms.find((r) => r.id === activeId);

  return (
    <nav aria-label="Floor plan" className="glass pointer-events-auto w-[8.25rem] rounded-2xl p-2 sm:w-[13rem] sm:p-3">
      <svg viewBox={plan.box} className="block w-full overflow-visible">
        <defs>
          <radialGradient id="radar-cone" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="3.4">
            <stop offset="0" stopColor="#F97316" stopOpacity="0.75" />
            <stop offset="1" stopColor="#F97316" stopOpacity="0.06" />
          </radialGradient>
        </defs>
        {plan.rooms.map(({ id, rect, outdoor }) => (
          <rect
            key={id} x={rect.x} y={-rect.y - rect.d} width={rect.w} height={rect.d}
            fill={id === activeId ? "rgba(249,115,22,0.14)" : "rgba(255,255,255,0.03)"}
            stroke={id === activeId ? "#F97316" : "rgba(244,244,245,0.42)"}
            strokeWidth="1.25" strokeDasharray={outdoor ? "3 2.5" : undefined} vectorEffect="non-scaling-stroke"
            className="transition-[fill,stroke] duration-300"
          />
        ))}
        {(flat.doors || []).map((d) => {
          const ax = d.wall === "x" ? d.width / 2 : 0, ay = d.wall === "y" ? d.width / 2 : 0;
          return <line key={d.rooms.join()} x1={d.x - ax} x2={d.x + ax} y1={-d.y - ay} y2={-d.y + ay} stroke="#0E0E11" strokeWidth="0.34" />;
        })}
        {active && (
          <g transform={`translate(${active.camera.x} ${-active.camera.y})`} className="pointer-events-none">
            <g ref={coneRef}><path ref={wedgeRef} fill="url(#radar-cone)" /></g>
          </g>
        )}
        {plan.rooms.map(({ id, name, rect, camera }) => (
          <g
            key={id} role="button" tabIndex={0} aria-label={name} aria-current={id === activeId ? "true" : undefined}
            onClick={() => onSelect(id)}
            onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSelect(id); } }}
            className="group cursor-pointer outline-none"
          >
            <title>{name}</title>
            <rect x={rect.x} y={-rect.y - rect.d} width={rect.w} height={rect.d} fill="transparent" className="group-hover:fill-alabaster/[0.07] group-focus-visible:fill-alabaster/15" />
            <circle
              cx={camera.x} cy={-camera.y} r={id === activeId ? 0.42 : 0.34}
              fill={id === activeId ? "#F97316" : "rgb(161 161 170 / 0.55)"} stroke="#F4F4F5" strokeWidth={id === activeId ? 1.5 : 0}
              vectorEffect="non-scaling-stroke" className="transition-[fill] duration-300 group-hover:stroke-[1.5]"
            />
          </g>
        ))}
      </svg>
    </nav>
  );
}

/** Outline of a view cone `hfov` degrees wide, pointing up. */
export function conePath(hfov, radius = 3.4) {
  const half = (Math.min(hfov, 170) * Math.PI) / 360;
  const x = Math.sin(half) * radius, y = -Math.cos(half) * radius;
  return `M0 0L${-x} ${y}A${radius} ${radius} 0 ${half > Math.PI / 2 ? 1 : 0} 1 ${x} ${y}Z`;
}
