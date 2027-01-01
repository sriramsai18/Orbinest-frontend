"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Maximize, Minimize, Orbit, Smartphone } from "lucide-react";
import FloorplanRadar, { conePath } from "@/components/viewer/FloorplanRadar";
import { createScene } from "@/lib/viewer/scene";
import { feet, portalsOf } from "@/lib/viewer/geometry";
import { useDeviceOrientation } from "@/hooks/useDeviceOrientation";
import "./viewer.css";

const pad = (n, width) => String(Math.abs(n)).padStart(width, "0");

/** What to call a panorama of this width. */
const resolutionName = (px) => (px ? `${Math.round(px / 1024)}K Equirectangular` : null);

function Toggle({ label, pressed, onClick, children }) {
  return (
    <button
      type="button" aria-pressed={pressed} aria-label={label} title={label} onClick={onClick}
      className={`viewer-focus flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition-colors ${
        pressed ? "bg-[#F97316]/20 text-[#F97316]" : "text-[#A1A1AA] hover:bg-white/10 hover:text-[#F4F4F5]"
      }`}
    >
      {children}
    </button>
  );
}

/**
 * Full-screen 360° tour of a flat.
 *
 * @param {Object} props
 * @param {Object} props.flat             See lib/viewer/demoFlat.js.
 * @param {string} [props.startRoom]      Room id; the first room by default.
 * @param {Function} [props.askForMotion] Extra permission step before the phone's sensors can be used.
 */
export default function SpatialViewer({ flat, startRoom, askForMotion }) {
  const shellRef = useRef(null), hostRef = useRef(null), sceneRef = useRef(null);
  const coneRef = useRef(null), wedgeRef = useRef(null), portalRefs = useRef(new Map());
  const yawRef = useRef(null), pitchRef = useRef(null), fovRef = useRef(null), dockRef = useRef(null);
  const [activeId, setActiveId] = useState(startRoom || flat.rooms[0].id);
  const [pictures, setPictures] = useState({});
  const [orbit, setOrbit] = useState(false);
  const [tilt, setTilt] = useState(false);
  const [full, setFull] = useState(false);
  const [note, setNote] = useState("");
  const [broken, setBroken] = useState(false);
  const { requestPermission, orientationRef, hasReceivedDataRef, stop } = useDeviceOrientation();

  const room = flat.rooms.find((r) => r.id === activeId);
  const portals = useMemo(() => portalsOf(flat, room), [flat, room]);
  const portalsRef = useRef(portals);
  portalsRef.current = portals;

  const say = useCallback((text) => setNote(text), []);
  useEffect(() => {
    if (!note) return undefined;
    const timer = setTimeout(() => setNote(""), 4200);
    return () => clearTimeout(timer);
  }, [note]);

  /* ---- the 3D view, and everything that follows the camera ---- */
  useEffect(() => {
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const shownWedge = { hfov: 0 };
    const onFrame = ({ yaw, pitch, fov, hfov, width, height, focal, project, moving }) => {
      const heading = ((Math.round(yaw) % 360) + 360) % 360;
      if (yawRef.current) yawRef.current.textContent = pad(heading, 3);
      if (pitchRef.current) pitchRef.current.textContent = `${Math.round(pitch) < 0 ? "-" : "+"}${pad(Math.round(pitch), 2)}`;
      if (fovRef.current) fovRef.current.textContent = pad(Math.round(fov), 2);
      coneRef.current?.setAttribute("transform", `rotate(${yaw.toFixed(2)})`);
      if (wedgeRef.current && (Math.abs(hfov - shownWedge.hfov) > 0.3 || !wedgeRef.current.hasAttribute("d"))) {
        shownWedge.hfov = hfov;
        wedgeRef.current.setAttribute("d", conePath(hfov));
      }
      portalsRef.current.forEach((portal) => {
        const el = portalRefs.current.get(portal.target.id);
        if (!el) return;
        const at = project(portal.yaw, portal.pitch);
        const visible = at && !moving && at.x > -60 && at.x < width + 60 && at.y > 40 && at.y < height + 30;
        el.style.opacity = visible ? "1" : "0";
        el.style.visibility = visible ? "visible" : "hidden";
        if (!visible) return;
        const scale = Math.min(1.5, Math.max(0.62, (focal / portal.distance) * 0.0062));
        el.style.transform = `translate3d(${at.x}px, ${at.y}px, 0)`;
        el.style.setProperty("--ring", scale.toFixed(3));
      });
    };
    let scene;
    try {
      scene = createScene(hostRef.current, {
        flat, roomId: startRoom || flat.rooms[0].id, calm, onFrame,
        onRoom: setActiveId,
        onPicture: (id, state, width) => setPictures((all) => ({ ...all, [id]: { state, width } })),
        onTouch: () => setOrbit(false),
      });
    } catch {
      setBroken(true);
      return undefined;
    }
    sceneRef.current = scene;
    if (!calm) setOrbit(true);
    return () => { scene.dispose(); sceneRef.current = null; };
  }, [flat, startRoom]);

  useEffect(() => { sceneRef.current?.setOrbit(orbit && !tilt); }, [orbit, tilt]);

  const goTo = (id, heading) => sceneRef.current?.goTo(id, heading === undefined ? {} : { heading });
  /** From the plan or the dock: walk through the doorway if there is one. */
  const visit = (id) => {
    const portal = portals.find((p) => p.target.id === id);
    goTo(id, portal?.yaw);
  };

  /* ---- phone tilt ---- */
  const tiltTimer = useRef(0);
  const stopTilt = useCallback(() => {
    clearTimeout(tiltTimer.current);
    sceneRef.current?.setTilt(null);
    stop();
    setTilt(false);
  }, [stop]);
  useEffect(() => () => { clearTimeout(tiltTimer.current); stop(); }, [stop]);
  const toggleTilt = async () => {
    if (tilt) return stopTilt();
    hasReceivedDataRef.current = false;
    const extra = askForMotion ? await askForMotion() : true;
    const allowed = extra && (await requestPermission()) === "granted";
    if (!allowed) return say("Motion access is off. Allow it in your browser to look around by moving the phone.");
    setTilt(true);
    setOrbit(false);
    let tries = 0;
    const begin = () => {
      if (hasReceivedDataRef.current) return sceneRef.current?.setTilt(() => orientationRef.current);
      if (++tries < 15) { tiltTimer.current = setTimeout(begin, 100); return undefined; }
      stopTilt();
      return say("No motion sensor found. Tilt works on phones and tablets.");
    };
    return begin();
  };

  /* ---- full screen ---- */
  useEffect(() => {
    const changed = () => setFull(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", changed);
    return () => document.removeEventListener("fullscreenchange", changed);
  }, []);
  const toggleFull = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await shellRef.current.requestFullscreen({ navigationUI: "hide" });
    } catch {
      say("This browser doesn’t allow full screen here.");
    }
  };

  const onKeyDown = (event) => {
    const scene = sceneRef.current;
    if (!scene || event.target !== hostRef.current) return;
    const step = { ArrowLeft: [-9, 0], ArrowRight: [9, 0], ArrowUp: [0, 6], ArrowDown: [0, -6] }[event.key];
    if (step) scene.nudge(...step);
    else if (event.key === "+" || event.key === "=") scene.zoom(-6);
    else if (event.key === "-") scene.zoom(6);
    else return;
    event.preventDefault();
  };

  const picture = pictures[activeId];
  const size = room.rect ? `${feet(room.rect.w)} × ${feet(room.rect.d)}` : null;
  const detail = picture?.state === "ready" ? resolutionName(picture.width) : picture?.state === "missing" ? "No panorama yet" : "Loading panorama";

  return (
    <div ref={shellRef} className="viewer fixed inset-0 overflow-clip bg-[#09090B] text-[#F4F4F5]" onKeyDown={onKeyDown}>
      <div
        ref={hostRef} tabIndex={0} role="group"
        aria-label={`360° view of the ${room.name}. Use the arrow keys to look around, and plus or minus to zoom.`}
        className="viewer-stage absolute inset-0 cursor-grab select-none active:cursor-grabbing"
      />
      {broken && (
        <p className="absolute inset-0 flex items-center justify-center px-8 text-center text-base">
          This browser can’t show 3D. Open the tour in an up-to-date Chrome, Safari, Edge or Firefox.
        </p>
      )}

      {/* Doorways */}
      <div className="pointer-events-none absolute inset-0">
        {portals.map((portal) => (
          <div
            key={`${activeId}-${portal.target.id}`}
            ref={(el) => { if (el) portalRefs.current.set(portal.target.id, el); else portalRefs.current.delete(portal.target.id); }}
            className="viewer-portal absolute left-0 top-0" style={{ opacity: 0, visibility: "hidden" }}
          >
            <button type="button" onClick={() => goTo(portal.target.id, portal.yaw)} className="group pointer-events-auto absolute -translate-x-1/2 cursor-pointer outline-none">
              <span className="viewer-rings" aria-hidden="true"><i /><i /><i /><b /></span>
              <span className="glass viewer-portal-label whitespace-nowrap rounded-full px-4 py-2 text-[13px] font-medium text-[#F4F4F5] transition-colors group-hover:border-[#F97316] group-focus-visible:border-[#F97316]">
                Enter {portal.target.name} <span className="text-[#F97316]">→</span>
              </span>
            </button>
          </div>
        ))}
      </div>

      {/* Name, room, size */}
      <header className="viewer-safe-top pointer-events-none absolute left-3 right-[9.75rem] sm:left-5 sm:right-auto">
        <div className="glass flex w-fit max-w-full flex-col gap-x-4 gap-y-1 rounded-2xl px-4 py-3 sm:flex-row sm:items-center">
          <p className="text-[13px] font-semibold tracking-[0.22em] text-[#F97316] sm:text-[15px]">
            ORBINEST<span className="text-[#F4F4F5]">°</span>
          </p>
          <span className="hidden h-8 w-px bg-white/10 sm:block" aria-hidden="true" />
          <div className="min-w-0">
            <h1 className="text-sm font-semibold leading-tight text-[#F4F4F5]">
              <span className="hidden sm:inline">{flat.name}, </span>{room.name}
            </h1>
            <p className="mt-1 font-viewer-mono text-[11.5px] leading-snug text-[#A1A1AA]">
              {size && <span className="whitespace-nowrap">{size}</span>}
              {size && <span className="hidden sm:inline"> • </span>}
              <span className="block whitespace-nowrap sm:inline">{detail}</span>
            </p>
          </div>
        </div>
      </header>

      <div className="viewer-safe-top pointer-events-none absolute right-3 sm:right-5">
        <FloorplanRadar flat={flat} activeId={activeId} coneRef={coneRef} wedgeRef={wedgeRef} onSelect={visit} />
      </div>

      {/* Rooms and controls */}
      <div className="viewer-safe-bottom pointer-events-none absolute inset-x-3 flex flex-col items-center gap-2.5">
        <p role="status" className={`glass max-w-[22rem] rounded-2xl px-4 py-2.5 text-center text-[13px] leading-snug transition-opacity ${note ? "opacity-100" : "opacity-0"}`}>
          {note || "\u00a0"}
        </p>
        <div ref={dockRef} className="pointer-events-auto flex max-w-full flex-col items-center gap-2.5 md:flex-row">
          <div className="glass order-1 flex items-center rounded-full p-1 md:order-2">
            <Toggle label="Auto-orbit" pressed={orbit && !tilt} onClick={() => { if (tilt) stopTilt(); setOrbit((v) => !v || tilt); }}><Orbit className="h-[18px] w-[18px]" /></Toggle>
            <Toggle label="Tilt phone to look around" pressed={tilt} onClick={toggleTilt}><Smartphone className="h-[18px] w-[18px]" /></Toggle>
            <Toggle label={full ? "Leave full screen" : "Full screen"} pressed={full} onClick={toggleFull}>{full ? <Minimize className="h-[18px] w-[18px]" /> : <Maximize className="h-[18px] w-[18px]" />}</Toggle>
          </div>
          <nav aria-label="Rooms" className="glass order-2 flex max-w-full items-center overflow-x-auto rounded-full p-1 md:order-1">
            {flat.rooms.map((r) => (
              <button
                key={r.id} type="button" aria-current={r.id === activeId ? "true" : undefined} onClick={() => visit(r.id)}
                className={`viewer-focus h-11 shrink-0 whitespace-nowrap rounded-full px-3.5 text-[13px] transition-colors sm:px-5 sm:text-sm ${
                  r.id === activeId ? "bg-[#F97316] font-bold text-[#09090B]" : "font-medium text-[#A1A1AA] hover:text-[#F4F4F5]"
                }`}
              >
                <span className="sm:hidden">{r.short || r.name}</span><span className="hidden sm:inline">{r.name}</span>
              </button>
            ))}
          </nav>
        </div>
      </div>

      {/* Camera readout */}
      <dl className="glass viewer-safe-bottom pointer-events-none absolute left-5 hidden items-center gap-5 rounded-full px-5 py-3 font-viewer-mono text-xs text-[#A1A1AA] xl:flex">
        {[["YAW", yawRef, "000"], ["PITCH", pitchRef, "+00"], ["FOV", fovRef, "75"]].map(([label, ref, first]) => (
          <div key={label} className="flex gap-2">
            <dt>{label}</dt>
            <dd className="text-[#F4F4F5]"><span ref={ref}>{first}</span><span className="text-[#F97316]">°</span></dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
