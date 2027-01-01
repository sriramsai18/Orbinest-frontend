"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, Loader2, Minus, Move3d, Plus, RefreshCw, X } from "lucide-react";
import { usePanoramaEngine } from "@/hooks/usePanoramaEngine.js";
import { cn } from "@/lib/utils";

export default function Custom360Viewer({
  panoramaUrl,
  hotspots = [],
  initialYaw = 0,
  initialPitch = 0,
  initialFov = 75,
  minFov = 30,
  maxFov = 100,
  accentColor = "#B9975B",
  className,
  onHotspotSelect,
}) {
  const containerRef = useRef(null);
  const hotspotElsRef = useRef(new Map());
  const [activeHotspotId, setActiveHotspotId] = useState(null);
  const [hasInteracted, setHasInteracted] = useState(false);

  // FIX: Store hotspots in a ref so we don't resubscribe to the RAF loop
  // every time a hotspot is added/edited. This prevents massive UI lag.
  const hotspotsRef = useRef(hotspots);
  useEffect(() => {
    hotspotsRef.current = hotspots;
  }, [hotspots]);

  const { isLoading, error, isRecovering, subscribeFrame, project, focusOn, zoomBy } =
    usePanoramaEngine({
      containerRef,
      panoramaUrl,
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

  return (
    <div className={cn("relative h-full w-full select-none overflow-hidden bg-black", className)}>
      <div
        ref={containerRef}
        role="application"
        aria-label="360-degree room view, drag to look around"
        className="absolute inset-0"
        onPointerDown={() => {
          setHasInteracted(true);
          setActiveHotspotId(null);
        }}
      />

      {hotspots.map((hotspot) => (
        <div
          key={hotspot.id}
          ref={(el) => {
            if (el) hotspotElsRef.current.set(hotspot.id, el);
            else hotspotElsRef.current.delete(hotspot.id);
          }}
          onPointerDown={(e) => e.stopPropagation()}
          className={cn(
            "absolute left-0 top-0 will-change-transform transition-opacity",
            activeHotspotId === hotspot.id ? "z-30" : "z-10"
          )}
          style={{ opacity: 0 }}
        >
          <button
            type="button"
            onClick={() => handleHotspotClick(hotspot)}
            aria-expanded={activeHotspotId === hotspot.id}
            aria-label={hotspot.title}
            className="group relative flex h-8 w-8 items-center justify-center rounded-full border border-white/40 bg-black/50 backdrop-blur-md transition-transform duration-200 hover:scale-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-black"
            style={{ boxShadow: `0 0 0 1px ${accentColor}55` }}
          >
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full opacity-40" style={{ backgroundColor: accentColor }} />
            <span className="relative h-2.5 w-2.5 rounded-full" style={{ backgroundColor: accentColor }} />
          </button>

          {activeHotspotId === hotspot.id && (
            <div
              className="absolute left-1/2 top-[calc(100%+12px)] w-64 -translate-x-1/2 rounded-lg border border-white/10 bg-black/85 p-4 text-left shadow-2xl backdrop-blur-md transition-opacity duration-150"
              onClick={(event) => event.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-2">
                <h4 className="text-sm font-medium leading-snug text-white">{hotspot.title}</h4>
                <button type="button" onClick={closeTooltip} aria-label="Close" className="shrink-0 text-white/40 transition-colors hover:text-white">
                  <X className="h-4 w-4" />
                </button>
              </div>
              {hotspot.description && (<p className="mt-1.5 text-xs leading-relaxed text-white/60">{hotspot.description}</p>)}
              {hotspot.tag && (
                <span className="mt-3 inline-block rounded-full border px-2.5 py-1 text-[11px] uppercase tracking-wide" style={{ borderColor: `${accentColor}66`, color: accentColor }}>
                  {hotspot.tag}
                </span>
              )}
            </div>
          )}
        </div>
      ))}

      {!hasInteracted && !isLoading && !error && !isRecovering && !activeHotspotId && (
        <div className="pointer-events-none absolute inset-x-0 bottom-6 z-10 flex justify-center">
          <div className="flex items-center gap-2 rounded-full border border-white/10 bg-black/50 px-4 py-2 text-xs text-white/70 backdrop-blur-md">
            <Move3d className="h-3.5 w-3.5" />
            Drag to look around
          </div>
        </div>
      )}

      {isLoading && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-black text-white/70">
          <Loader2 className="h-6 w-6 animate-spin" />
          <p className="text-sm tracking-wide">Loading room…</p>
        </div>
      )}

      {isRecovering && (
        <div className="absolute inset-0 z-30 flex flex-col items-center justify-center gap-3 bg-black/80 backdrop-blur-md text-white/80">
          <Loader2 className="h-6 w-6 animate-spin text-amber-400" />
          <p className="text-sm tracking-wide">{error || "Rendering paused — restoring..."}</p>
        </div>
      )}

      {error && !isRecovering && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-4 bg-gradient-to-br from-neutral-900 to-black px-6 text-center text-white/80">
          <div className="flex h-16 w-16 items-center justify-center rounded-full border border-amber-400/30 bg-amber-400/10">
            <AlertTriangle className="h-7 w-7 text-amber-400" />
          </div>
          <div>
            <p className="text-sm font-medium text-white">Panorama unavailable</p>
            <p className="mt-1 max-w-xs text-xs text-white/50">{error}</p>
          </div>
          <button type="button" onClick={() => window.location.reload()} className="flex items-center gap-2 rounded-full bg-white px-5 py-2.5 text-sm font-medium text-black transition-opacity hover:opacity-90">
            <RefreshCw className="h-4 w-4" />
            Retry
          </button>
        </div>
      )}

      {!isLoading && !error && !isRecovering && (
        <div className="absolute bottom-4 right-4 z-20 flex flex-col overflow-hidden rounded-full border border-white/10 bg-black/50 backdrop-blur-md">
          <button type="button" onClick={() => zoomBy(-8)} aria-label="Zoom in" className="flex h-9 w-9 items-center justify-center text-white/80 transition-colors hover:bg-white/10 hover:text-white">
            <Plus className="h-4 w-4" />
          </button>
          <div className="h-px w-full bg-white/10" />
          <button type="button" onClick={() => zoomBy(8)} aria-label="Zoom out" className="flex h-9 w-9 items-center justify-center text-white/80 transition-colors hover:bg-white/10 hover:text-white">
            <Minus className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  );
}