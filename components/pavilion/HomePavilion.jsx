"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import FloorplanRadar, { conePath } from "@/components/viewer/FloorplanRadar";
import { openingPlan, shotAt } from "./choreography";
import { showFirstFrame } from "@/lib/firstFrame";
import { clock, kelvin, smooth, solar } from "@/lib/pavilion/daylight";
import { EYE, MATERIALS, RADAR } from "@/lib/pavilion/plan";
import Logo from "@/components/Logo";
import "./pavilion.css";

const PavilionScene = dynamic(() => import("./Scene"), { ssr: false });

const SHOTS = [
  { badge: "01 · SPATIAL EXTRUSION", title: "Let clients stand in the room before they visit.", text: "We turn finished rooms into 360° tours for interior designers and builders. Scroll, and this plan becomes one." },
  { badge: "02 · MATERIAL & INTERIOR CURATION", title: "The stone has a name. So does the timber.", text: "Pin a material where it sits in the room. Clients tap it and read what it is." },
  { badge: "03 · DAYLIGHT & SHADOW STUDY", title: "See where the sun falls at four o’clock.", text: null },
  { badge: null, title: null, text: null },
];
const WORDS = [[-1, -0.5, 0.055, 0.1], [0.43, 0.46, 0.5, 0.53], [0.53, 0.555, 0.58, 0.615]];
const band = (p, [a, b, c, d]) => smooth(a, b, p) * (1 - smooth(c, d, p));

function supportsWebGL() {
  try { return Boolean(document.createElement("canvas").getContext("webgl2")); } catch { return false; }
}
/** Phones and small machines get the lighter pipeline from the start. */
function isModestDevice() {
  const coarse = window.matchMedia("(pointer: coarse)").matches;
  return coarse || (navigator.deviceMemory && navigator.deviceMemory < 6) || (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4 && coarse);
}

export default function HomePavilion() {
  const trackRef = useRef(null), stageRef = useRef(null), progress = useRef({ p: 0 });
  const badgeRef = useRef(null), words = useRef([]), callouts = useRef(new Map()), pins = useRef(new Map());
  const sun = { time: useRef(null), az: useRef(null), el: useRef(null), k: useRef(null), bar: useRef(null), panel: useRef(null) };
  const coneRef = useRef(null), wedgeRef = useRef(null), yawRef = useRef(null), lockHud = useRef(null), barRef = useRef(null);
  const [mode, setMode] = useState("wait"); // wait | live | still
  const planRef = useRef(null), kick = useRef(null);
  const [low, setLow] = useState(false);
  const [fixed, setFixed] = useState(false); // ?quality=high or ?quality=low keeps one pipeline
  const [ready, setReady] = useState(false);
  const [locked, setLocked] = useState(false);
  const [active, setActive] = useState(true);
  const [open, setOpen] = useState(null);

  useEffect(() => { const asked = new URLSearchParams(window.location.search).get("quality"); setFixed(Boolean(asked)); setLow(asked ? asked === "low" : isModestDevice()); setMode(supportsWebGL() ? "live" : "still"); }, []);

  useEffect(() => {
    if (mode !== "live") return undefined;
    gsap.registerPlugin(ScrollTrigger);
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const tween = gsap.to(progress.current, {
      p: 1, ease: "none",
      scrollTrigger: { trigger: trackRef.current, start: "top top", end: "bottom bottom", scrub: calm ? true : 1.2 },
      onUpdate: () => kick.current?.(),
    });
    const seen = new IntersectionObserver(([e]) => setActive(e.isIntersecting));
    seen.observe(trackRef.current);
    return () => { tween.scrollTrigger?.kill(); tween.kill(); seen.disconnect(); };
  }, [mode]);

  // A 20 KB picture of the plan lies exactly where the 3D will draw it.
  useEffect(() => {
    if (ready || mode === "still") return undefined;
    const place = () => {
      const stage = stageRef.current, img = planRef.current;
      if (!stage || !img) return;
      const { scale, left, top } = openingPlan(stage.clientWidth, stage.clientHeight);
      Object.assign(img.style, { width: `${11.6 * scale}px`, height: `${9.2 * scale}px`, transform: `translate(${left - 5.8 * scale}px, ${top - 4.6 * scale}px)`, visibility: "visible" });
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [ready, mode]);
  const onReady = useCallback(() => setReady(true), []);
  const onLock = useCallback((value) => { setLocked(value); if (!value) setOpen(null); }, []);

  const scratch = useRef({ shot: -1, hfov: 0 });
  const onFrame = useCallback(({ p, hour, size, fov, yaw, project }) => {
    const s = scratch.current, show = (el, o) => { if (el) { el.style.opacity = o; el.style.visibility = o < 0.02 ? "hidden" : "visible"; } };
    const place = (el, point, o) => {
      if (!el) return;
      const { ahead, x, y } = project(point);
      const inside = ahead && x > 12 && x < size.width - 12 && y > 70 && y < size.height - 60;
      show(el, inside ? o : 0);
      el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
      el.dataset.low = y > size.height - 190;
      el.dataset.side = x > size.width * 0.6 ? "left" : "right";
    };
    const shot = shotAt(p);
    if (shot !== s.shot) { s.shot = shot; if (badgeRef.current && SHOTS[shot].badge) badgeRef.current.textContent = SHOTS[shot].badge; }
    if (barRef.current) barRef.current.style.transform = `scaleX(${p})`;
    words.current.forEach((el, i) => show(el, band(p, WORDS[i])));
    const lock = smooth(0.9, 0.945, p);
    show(badgeRef.current?.parentElement, 1 - smooth(0.76, 0.8, p));
    show(lockHud.current, lock);
    show(sun.panel.current, smooth(0.53, 0.56, p) * (1 - smooth(0.755, 0.785, p)));
    if (p > 0.5 && p < 0.8) {
      const { azimuth, elevation } = solar(hour);
      sun.time.current.textContent = clock(hour);
      sun.az.current.textContent = `${azimuth.toFixed(1)}°`;
      sun.el.current.textContent = `${elevation.toFixed(1)}°`;
      sun.k.current.textContent = `${kelvin(hour)}K`;
      sun.bar.current.style.transform = `scaleX(${(hour - 8) / 9.5})`;
    }
    MATERIALS.forEach((m) => {
      if (m.show) { const [a, b] = m.show; place(callouts.current.get(m.id), m.point, band(p, [a, a + 0.02, b - 0.02, b])); }
      place(pins.current.get(m.id), m.pin || m.point, lock);
    });
    if (lock > 0) {
      const hfov = (2 * Math.atan(Math.tan((fov * Math.PI) / 360) * (size.width / size.height)) * 180) / Math.PI;
      coneRef.current?.setAttribute("transform", `rotate(${yaw.toFixed(2)})`);
      if (Math.abs(hfov - s.hfov) > 0.3) { s.hfov = hfov; wedgeRef.current?.setAttribute("d", conePath(hfov, 3.4)); }
      if (yawRef.current) yawRef.current.textContent = String(Math.round((yaw + 360) % 360)).padStart(3, "0");
    }
    // refs never change, so this callback can stay the same for the whole visit
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const links = (
    <>
      <Link href="/demo" className="pv-button pv-primary">Explore Full Portfolio <span aria-hidden="true">→</span></Link>
      <Link href="/admin/projects" className="pv-button pv-glass">Client Login</Link>
    </>
  );

  return (
    <div className="viewer pv">
      {mode === "still" ? (
        <main>
          <section className="pv-still">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/pavilion/still.webp" onLoad={showFirstFrame} ref={(el) => { if (el?.complete) showFirstFrame(); }} alt="Living pavilion with a low sofa, a travertine table and black steel windows onto a garden" />
            <div>
              <p className="wordmark">ORBINEST<span>°</span></p>
              <h1>{SHOTS[0].title}</h1>
              <p>We turn finished rooms into 360° tours for interior designers and builders.</p>
              <div className="pv-links">{links}</div>
            </div>
          </section>
        </main>
      ) : (
        <main ref={trackRef} className="pv-track">
          <div ref={stageRef} className="pv-stage">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/pavilion/plan.webp" ref={(el) => { planRef.current = el; if (el?.complete) showFirstFrame(); }} onLoad={showFirstFrame} alt="" fetchPriority="high" className="pv-plan" data-gone={ready || undefined} />
            {mode === "live" && <PavilionScene progress={progress} kick={kick} onFrame={onFrame} onLock={onLock} onReady={onReady} locked={locked} lowStart={low} fixed={fixed} active={active} />}

            <header className="pv-top">
              <div className="glass pv-badge">
                <p className="wordmark">ORBINEST<span>°</span></p>
                <i aria-hidden="true" />
                <p ref={badgeRef} className="mono">{SHOTS[0].badge}</p>
              </div>
            </header>

            {SHOTS.slice(0, 3).map((shot, i) => (
              <div key={shot.badge} ref={(el) => { words.current[i] = el; }} className={`pv-words pv-words-${i}`} style={i ? { opacity: 0, visibility: "hidden" } : undefined}>
                {i === 0 ? <h1>{shot.title}</h1> : <h2>{shot.title}</h2>}
                {shot.text && <p>{shot.text}</p>}
              </div>
            ))}

            {MATERIALS.filter((m) => m.show).map((m) => (
              <div key={m.id} ref={(el) => { if (el) callouts.current.set(m.id, el); }} className="pv-callout" style={{ opacity: 0, visibility: "hidden" }}>
                <b aria-hidden="true" /><span className="glass">{m.name}</span>
              </div>
            ))}

            <div ref={sun.panel} className="glass pv-sun mono" style={{ opacity: 0, visibility: "hidden" }}>
              <p className="pv-time" ref={sun.time}>08:00 AM</p>
              <div className="pv-sunbar" aria-hidden="true"><i ref={sun.bar} /></div>
              <p className="pv-range"><span>08:00 AM</span><span>05:30 PM</span></p>
              <dl>
                <div><dt>AZ</dt><dd ref={sun.az}>000°</dd></div>
                <div><dt>EL</dt><dd ref={sun.el}>00°</dd></div>
                <div><dt>CCT</dt><dd ref={sun.k}>0000 K</dd></div>
              </dl>
              <p className="pv-place">Hyderabad, 21 December</p>
            </div>

            {/* 360° view */}
            {MATERIALS.map((m) => (
              <div key={m.id} ref={(el) => { if (el) pins.current.set(m.id, el); }} className="pv-pin" style={{ opacity: 0, visibility: "hidden" }}>
                <button type="button" aria-expanded={open === m.id} onClick={() => setOpen((v) => (v === m.id ? null : m.id))}>
                  <b aria-hidden="true" /><span className="sr-only">{m.name}</span>
                </button>
                {open === m.id && <div className="glass"><strong>{m.name}</strong><span>{m.detail}</span></div>}
              </div>
            ))}
            <div ref={lockHud} className="pv-lock" style={{ opacity: 0, visibility: "hidden" }}>
              <div className="glass pv-badge pv-lock-name">
                <p className="wordmark">ORBINEST<span>°</span></p>
                <i aria-hidden="true" />
                <p className="mono">LIVING PAVILION • 360° LOCKED <em>YAW <span ref={yawRef}>000</span>°</em></p>
              </div>
              <div className="pv-radar"><FloorplanRadar flat={RADAR} activeId="pavilion" coneRef={coneRef} wedgeRef={wedgeRef} onSelect={() => {}} /></div>
              <div className="pv-dock">
                <p className="pv-hint" style={{ visibility: open ? "hidden" : undefined }}>Drag to look around</p>
                <div className="pv-links">{links}</div>
              </div>
            </div>

            {!ready && mode === "live" && <p role="status" className="pv-loading mono">Loading the room</p>}
            <div className="pv-progress" aria-hidden="true" style={{ visibility: locked ? "hidden" : undefined }}><i ref={barRef} /></div>
          </div>
        </main>
      )}
      <footer className="pv-footer">
        <Logo className="pv-footer-logo" />
        <p>© {new Date().getFullYear()} Orbinest, Hyderabad</p>
        <p>The Living Pavilion was modelled on a computer. Plant model by Rico Cilliers (CC0) and Eric Chadwick, © Darmstadt Graphics Group GmbH (<a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>), simplified.</p>
      </footer>
    </div>
  );
}
