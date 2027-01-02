"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, Loader2, Minus, Move3d, Plus, RefreshCw } from "lucide-react";
import { usePanoramaEngine } from "@/hooks/usePanoramaEngine.js";
import { cn } from "@/lib/utils";

export default function Custom360Viewer({
  panoramaUrl,
  previewUrl,
  hotspots = [],
  initialYaw = 0,
  initialPitch = 0,
  initialFov = 75,
  minFov = 30,
  maxFov = 100,
  className,
  onHotspotSelect,
}) {
  const containerRef = useRef(null);
  const hotspotElsRef = useRef(new Map());
  const [activeHotspotId, setActiveHotspotId] = useState(null);
  const [hasInteracted, setHasInteracted] = useState(false);

  // In a ref, so the frame callback does not have to subscribe again for every change.
  const hotspotsRef = useRef(hotspots);
  useEffect(() => {
    hotspotsRef.current = hotspots;
  }, [hotspots]);

  const { isLoading, error, isRecovering, subscribeFrame, redraw, project, focusOn, zoomBy } =
    usePanoramaEngine({
      containerRef,
      panoramaUrl,
      previewUrl,
      initialFov,
      minFov,
      maxFov,
      initialYaw,
      initialPitch,
    });

  useEffect(() => {
    const unsubscribe = subscribeFrame(() => {
      // Read from ref instead of closure variable
      hotspotsRef.current.forEach((hotspot) => {
        const el = hotspotElsRef.current.get(hotspot.id);
        if (!el) return;

        if (!project) return;
        const projection = project(hotspot.pitch, hotspot.yaw);
        if (!projection) return;

        const { x, y, visible } = projection;
        el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -50%)`;
        el.style.opacity = visible ? "1" : "0";
        el.style.pointerEvents = visible ? "auto" : "none";
      });
    });
    return unsubscribe;
  }, [subscribeFrame, project]);
  useEffect(redraw, [hotspots, redraw]); // a new pin has to be put in its place even if nothing moves

  const closeTooltip = useCallback(() => setActiveHotspotId(null), []);

  const handleHotspotClick = useCallback(
    (hotspot) => {
      setActiveHotspotId((current) => (current === hotspot.id ? null : hotspot.id));
      focusOn(hotspot.pitch, hotspot.yaw);
      onHotspotSelect?.(hotspot);
    },
    [focusOn, onHotspotSelect]
  );

  useEffect(() => {
    if (!activeHotspotId) return undefined;
    function onKeyDown(event) {
      if (event.key === "Escape") closeTooltip();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeHotspotId, closeTooltip]);

  const idle = !isLoading && !error && !isRecovering;

  return (
    <div className={cn("relative h-full w-full select-none overflow-hidden bg-obsidian text-sm", className)}>
      <div
        ref={containerRef} role="application" aria-label="360° view of the room. Drag to look around." className="absolute inset-0"
        onPointerDown={() => { setHasInteracted(true); setActiveHotspotId(null); }}
      />

      {hotspots.map((hotspot) => {
        const open = activeHotspotId === hotspot.id;
        return (
          <div
            key={hotspot.id}
            ref={(el) => { if (el) hotspotElsRef.current.set(hotspot.id, el); else hotspotElsRef.current.delete(hotspot.id); }}
            onPointerDown={(e) => e.stopPropagation()}
            className={cn("absolute left-0 top-0 will-change-transform", open ? "z-30" : "z-10")}
            style={{ opacity: 0 }}
          >
            <button type="button" onClick={() => handleHotspotClick(hotspot)} aria-expanded={open} aria-label={hotspot.title} className="group flex h-11 w-11 items-center justify-center rounded-full">
              <span className={cn("h-3 w-3 rounded-full bg-accent shadow-[0_0_0_4px_rgb(249_115_22_/_0.28),0_0_0_5px_rgb(244_244_245_/_0.85)] transition-transform group-hover:scale-125", open && "scale-125")} />
            </button>
            {open && (
              <div className="glass absolute left-1/2 top-12 w-max max-w-[min(17em,70vw)] -translate-x-1/2 rounded-xl px-4 py-3">
                <h2 className="font-semibold leading-snug">{hotspot.title}</h2>
                {hotspot.description && <p className="mt-1 text-slate">{hotspot.description}</p>}
                {hotspot.tag && <p className="mt-1.5 text-accent">{hotspot.tag}</p>}
              </div>
            )}
          </div>
        );
      })}

      {idle && !hasInteracted && !activeHotspotId && (
        <p className="pointer-events-none absolute inset-x-0 top-1/2 z-10 mt-10 flex justify-center">
          <span className="glass flex items-center gap-2 rounded-full px-4 py-2"><Move3d className="h-4 w-4" />Drag to look around</span>
        </p>
      )}
      {(isLoading || isRecovering) && <p role="status" className="absolute inset-0 z-20 flex items-center justify-center gap-3 bg-obsidian text-slate"><Loader2 className="h-5 w-5 animate-spin" />Loading the room</p>}
      {error && !isRecovering && (
        <div role="alert" className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-4 bg-obsidian px-6 text-center">
          <AlertTriangle className="h-6 w-6 text-accent" />
          <p>{error}</p>
          <button type="button" onClick={() => window.location.reload()} className="btn btn-primary"><RefreshCw />Try Again</button>
        </div>
      )}
      {idle && (
        <div className="glass absolute z-20 flex flex-col overflow-hidden rounded-full" style={{ bottom: "var(--safe-bottom)", right: "var(--safe-right)" }}>
          <button type="button" onClick={() => zoomBy(-8)} aria-label="Zoom in" className="flex h-11 w-11 items-center justify-center hover:text-accent"><Plus className="h-4 w-4" /></button>
          <button type="button" onClick={() => zoomBy(8)} aria-label="Zoom out" className="flex h-11 w-11 items-center justify-center border-t border-alabaster/10 hover:text-accent"><Minus className="h-4 w-4" /></button>
        </div>
      )}
    </div>
  );
}
