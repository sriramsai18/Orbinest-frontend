"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useReducedMotion } from "framer-motion";

const RoomSphere = dynamic(() => import("@/components/three/RoomSphere"), { ssr: false });

const SPOTS = [
  { name: "Window seat", material: "Teak ledge, cotton cushions", yaw: 4, pitch: -19 },
  { name: "Pendant light", material: "Hand-bent cane on brass", yaw: 30, pitch: 16 },
  { name: "Lounge chair", material: "Solid teak, cotton seat", yaw: -40, pitch: -22 },
  { name: "Bookshelf", material: "Teak with cane drawer fronts", yaw: -80, pitch: -2 },
  { name: "Sofa", material: "Oatmeal linen blend", yaw: 84, pitch: -20 },
  { name: "Jaali screen", material: "Carved teak lattice", yaw: -154, pitch: 0 },
];

const clamp = (v) => Math.min(1, Math.max(0, v));
const between = (v, a, b) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;

/** Where the camera is for a scroll position from 0 to 1. */
function viewAt(t, wide, look, sway) {
  const spread = between(t, 0.1, 0.3), close = between(t, 0.34, 0.47), enter = between(t, 0.62, 0.84);
  const passing = between(t, 0.6, 0.68) * (1 - between(t, 0.74, 0.84));
  return {
    open: mix(mix(0.78, 1.2, spread), 0, close) + passing * 0.5,
    cutaway: 1,
    distance: mix(mix(wide ? 4.9 : 5.8, wide ? 5.7 : 6.8, spread * (1 - close)), 0, enter),
    yaw: mix(sway + mix(-14, 16, spread), look.yaw, enter),
    pitch: mix(mix(-9, -4, close), look.pitch, enter),
    x: wide ? mix(0.235, 0, enter) : 0,
    y: wide ? 0 : mix(0.17, 0, enter),
    fov: mix(42, wide ? 68 : 88, enter),
    sun: 1 - between(t, 0.6, 0.72),
  };
}

function Chapter({ innerRef, children }) {
  return (
    <div
      ref={innerRef}
      className="absolute inset-x-6 bottom-[9svh] md:inset-x-auto md:bottom-auto md:left-[7vw] md:top-1/2 md:w-[min(34rem,42vw)] md:-translate-y-1/2"
    >
      {children}
    </div>
  );
}

const HEADING = "text-balance text-[clamp(2.1rem,4.6vw,4.25rem)] font-light leading-[1.06] tracking-[-0.025em] text-white";
const BODY = "mt-5 max-w-[42ch] text-base leading-relaxed text-white/75 md:text-lg";
const PRIMARY = "inline-flex min-h-12 items-center justify-center rounded-full bg-[#ff9f1a] px-7 text-sm font-semibold text-black transition-colors hover:bg-[#ffb84d] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#ffb31a]";

export default function HomeExperience() {
  const reduced = useReducedMotion();
  const [flat, setFlat] = useState(false);
  const [active, setActive] = useState(null);
  const trackRef = useRef(null);
  const view = useRef(viewAt(0, true, { yaw: 0, pitch: 0 }, 0));
  const look = useRef({ yaw: 14, pitch: -3 });
  const chapters = useRef([]);
  const spots = useRef([]);
  const insideRef = useRef(null);
  const progress = useRef(0);
  const drag = useRef(null);
  const still = Boolean(reduced);

  useEffect(() => {
    if (flat) return undefined;
    const wideQuery = window.matchMedia("(min-width: 768px)");
    let frame = 0;
    const started = performance.now();
    const ranges = [[-1, -0.5, 0.06, 0.13], [0.15, 0.22, 0.34, 0.4], [0.42, 0.48, 0.58, 0.65]];
    const tick = (time) => {
      const track = trackRef.current;
      if (track) {
        const length = track.offsetHeight - window.innerHeight;
        const t = clamp((window.scrollY - track.offsetTop) / Math.max(1, length));
        progress.current = t;
        const sway = still ? 0 : Math.sin((time - started) / 4200) * 9;
        view.current = viewAt(t, wideQuery.matches, look.current, sway);
        ranges.forEach(([a, b, c, d], i) => {
          const el = chapters.current[i];
          if (!el) return;
          const shown = between(t, a, b) * (1 - between(t, c, d));
          el.style.opacity = shown;
          el.style.visibility = shown < 0.02 ? "hidden" : "visible";
        });
        const inside = between(t, 0.84, 0.92);
        if (insideRef.current) {
          insideRef.current.style.opacity = inside;
          insideRef.current.style.visibility = inside < 0.02 ? "hidden" : "visible";
        }
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [flat, still]);

  const placeSpots = (project, now) => {
    SPOTS.forEach((spot, i) => {
      const el = spots.current[i];
      if (!el) return;
      const at = project(spot.yaw, spot.pitch);
      const shown = at.visible && now.distance < 0.06;
      el.style.visibility = shown ? "visible" : "hidden";
      el.style.transform = `translate(${at.x}px, ${at.y}px)`;
    });
  };

  const turnTo = (i) => {
    setActive(i);
    const turns = Math.round((look.current.yaw - SPOTS[i].yaw) / 360) * 360;
    look.current = { yaw: SPOTS[i].yaw + turns, pitch: SPOTS[i].pitch * 0.6 };
  };

  const onPointerDown = (event) => {
    if (event.target.closest("button, a")) return;
    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const onPointerMove = (event) => {
    if (drag.current?.id !== event.pointerId) return;
    const perPixel = 68 / window.innerHeight;
    look.current = {
      yaw: look.current.yaw - (event.clientX - drag.current.x) * perPixel * 1.25,
      pitch: Math.min(60, Math.max(-60, look.current.pitch + (event.pointerType === "mouse" ? (event.clientY - drag.current.y) * perPixel : 0))),
    };
    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
  };
  const endDrag = () => { drag.current = null; };

  const stepInside = () => {
    const track = trackRef.current;
    window.scrollTo({ top: track.offsetTop + track.offsetHeight - window.innerHeight, behavior: still ? "auto" : "smooth" });
  };

  const intro = (
    <>
      <h1 className={HEADING}>Photograph a room. Let people stand inside it.</h1>
      <p className={BODY}>
        Orbinest turns phone photos into 360° tours for interior designers and builders. Your clients open a link and look around.
      </p>
      <div className="mt-8 flex flex-wrap gap-3">
        {!flat && (
          <button type="button" onClick={stepInside} className={PRIMARY}>Step inside</button>
        )}
        {flat && <Link href="/admin/projects" className={PRIMARY}>Sign in</Link>}
      </div>
    </>
  );
  const take = (
    <>
      <h2 className={HEADING}>Stand in the middle and take 72 photos.</h2>
      <p className={BODY}>Your phone shows where to point next. Hold it steady on each mark and it takes the photo for you.</p>
    </>
  );
  const join = (
    <>
      <h2 className={HEADING}>They close into one room.</h2>
      <p className={BODY}>Orbinest lines the photos up, evens out the light and joins them from floor to ceiling.</p>
    </>
  );

  return (
    <div className="bg-[#050505] text-white selection:bg-[#ff9f1a] selection:text-black">
      <header className="pointer-events-none fixed inset-x-0 top-0 z-40 bg-gradient-to-b from-black/70 to-transparent">
        <div className="flex items-center justify-between px-6 py-5 md:px-[7vw]">
          <span className="text-sm font-light uppercase tracking-[0.42em] text-white">
            Orbinest<span className="ml-0.5 text-[#ffaa00]">°</span>
          </span>
          <Link href="/admin/projects" className="pointer-events-auto rounded-full px-4 py-2 text-sm text-white/85 transition-colors hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#ffb31a]">
            Sign in
          </Link>
        </div>
      </header>

      <main>
        {flat ? (
          <>
            <section className="relative flex min-h-[100svh] items-end md:items-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/room/sample-2k.webp" alt="A sample living room at sunset, seen all the way round" className="absolute inset-0 h-full w-full object-cover" />
              <div className="absolute inset-0 bg-gradient-to-t from-black via-black/70 to-black/30 md:bg-gradient-to-r" />
              <div className="relative max-w-2xl px-6 pb-16 pt-32 md:px-[7vw]">{intro}</div>
            </section>
            <section className="grid gap-16 px-6 py-24 md:grid-cols-2 md:px-[7vw]">
              <div>{take}</div>
              <div>{join}</div>
            </section>
          </>
        ) : (
          <section ref={trackRef} className="relative h-[520svh]">
            <div className="sticky top-0 h-[100svh] overflow-clip">
              <RoomSphere view={view} still={still} fromSun onFrame={placeSpots} onUnavailable={() => setFlat(true)} className="absolute inset-0" />
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/85 via-black/10 to-transparent md:hidden" />

              <Chapter innerRef={(el) => { chapters.current[0] = el; }}>{intro}</Chapter>
              <Chapter innerRef={(el) => { chapters.current[1] = el; }}>{take}</Chapter>
              <Chapter innerRef={(el) => { chapters.current[2] = el; }}>{join}</Chapter>

              <div
                ref={insideRef}
                style={{ visibility: "hidden", opacity: 0, touchAction: "pan-y" }}
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={endDrag}
                onPointerCancel={endDrag}
                className="absolute inset-0 cursor-grab active:cursor-grabbing"
              >
                {SPOTS.map((spot, i) => (
                  <div key={spot.name} ref={(el) => { spots.current[i] = el; }} className="absolute left-0 top-0">
                    <button
                      type="button"
                      onClick={() => (active === i ? setActive(null) : turnTo(i))}
                      aria-expanded={active === i}
                      className="absolute -left-6 -top-6 flex h-12 w-12 items-center justify-center rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#ffb31a]"
                    >
                      <span className={`block rounded-full border-2 border-white shadow-[0_0_0_5px_rgba(0,0,0,0.35)] transition-all ${active === i ? "h-5 w-5 bg-[#ff9f1a]" : "h-3.5 w-3.5 bg-white/90"}`} />
                      <span className="sr-only">{spot.name}</span>
                    </button>
                    {active === i && (
                      <div className="pointer-events-none absolute left-7 top-0 w-max max-w-[11.5rem] -translate-y-1/2 rounded-sm bg-[#050505]/90 px-3.5 py-2.5 md:max-w-none">
                        <p className="text-sm font-semibold text-white">{spot.name}</p>
                        <p className="mt-0.5 text-sm text-white/75">{spot.material}</p>
                      </div>
                    )}
                  </div>
                ))}
                <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/50 to-transparent px-6 pb-8 pt-28 md:px-[7vw]">
                  <h2 className="text-2xl font-light tracking-[-0.015em] text-white md:text-4xl">Now look around.</h2>
                  <p className="mt-2 max-w-[46ch] text-sm leading-relaxed text-white/80 md:text-base">
                    Drag to turn. Tap a mark to see what something is made of. This sample room was made on a computer.
                  </p>
                </div>
              </div>
            </div>
          </section>
        )}

        <section className="relative px-6 pb-28 pt-28 md:px-[7vw] md:pb-40 md:pt-40">
          <h2 className={`${HEADING} max-w-[17ch]`}>Show finished work to people who can’t visit.</h2>
          <dl className="mt-16 grid gap-x-16 gap-y-12 md:grid-cols-3">
            {[
              ["Name every material", "Mark the teak, the fabric and the finish right where people see them. Add the brand if you want to."],
              ["Share one link", "Clients open the tour in their browser. They don’t need an app or an account."],
              ["Publish when it’s ready", "Only your team sees a project until you publish it. You can make it private again at any time."],
            ].map(([term, text]) => (
              <div key={term} className="border-t border-[#d4a017]/50 pt-6">
                <dt className="text-lg font-semibold text-white">{term}</dt>
                <dd className="mt-3 max-w-[38ch] leading-relaxed text-white/70">{text}</dd>
              </div>
            ))}
          </dl>
          <Link href="/admin/projects" className={`${PRIMARY} mt-16`}>Sign in</Link>
        </section>
      </main>

      <footer className="px-6 pb-10 text-sm text-white/55 md:px-[7vw]">© {new Date().getFullYear()} Orbinest, Hyderabad</footer>
    </div>
  );
}
