"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Loader2, MousePointerClick, Trash2 } from "lucide-react";
import { usePanoramaEngine } from "@/hooks/usePanoramaEngine.js";
import { createClient } from "@/lib/supabase/client";
import HotspotModal from "@/components/HotspotModal";
import { cn } from "@/lib/utils";

/**
 * @typedef {import("./Custom360Viewer").Hotspot} Hotspot
 */

/**
 * Admin360Editor
 * ---------------
 * Extends the panorama viewing experience with an authoring workflow:
 *   - Alt+Click or double-click anywhere on the sphere raycasts the hit
 *     point and converts it to (pitch, yaw)
 *   - A metadata modal collects title / description / tag
 *   - The new hotspot is appended to the project's `hotspots` JSONB column
 *     in Supabase, and local state is updated (optimistic, with rollback
 *     on failure)
 *   - Existing hotspots can be removed the same way
 *
 * @param {Object} props
 * @param {string} props.projectId              Supabase `projects.id`.
 * @param {string} props.panoramaUrl             Public URL of the equirectangular image.
 * @param {Hotspot[]} [props.initialHotspots]    Hotspots already saved for this project.
 * @param {(hotspots: Hotspot[]) => void} [props.onHotspotsChange]
 * @param {string} [props.className]
 */
export default function Admin360Editor({
  projectId,
  panoramaUrl,
  initialHotspots = [],
  onHotspotsChange,
  className,
}) {
  const containerRef = useRef(null);
  const hotspotElsRef = useRef(new Map());
  const supabase = useMemo(() => createClient(), []);

  const [hotspots, setHotspots] = useState(initialHotspots);
  const [pendingPoint, setPendingPoint] = useState(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState(null);
  const [deletingId, setDeletingId] = useState(null);

  // Mirror hotspots into a ref so the RAF subscription doesn't have to
  // resubscribe every time a hotspot is added or removed.
  const hotspotsRef = useRef(hotspots);
  useEffect(() => {
    hotspotsRef.current = hotspots;
  }, [hotspots]);

  const { isLoading, error, subscribeFrame, project, raycastAtClient } =
    usePanoramaEngine({ containerRef, panoramaUrl });

  // Keep hotspot pins positioned in real time.
  useEffect(() => {
    const unsubscribe = subscribeFrame(() => {
      hotspotsRef.current.forEach((hotspot) => {
        const el = hotspotElsRef.current.get(hotspot.id);
        if (!el) return;
        const { x, y, visible } = project(hotspot.pitch, hotspot.yaw);
        el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(
          1
        )}px, 0) translate(-50%, -50%)`;
        el.style.opacity = visible ? "1" : "0";
        el.style.pointerEvents = visible ? "auto" : "none";
      });
    });
    return unsubscribe;
  }, [subscribeFrame, project]);

  // Alt+Click or double-click on the panorama places a new hotspot target.
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return undefined;

    function placeAt(clientX, clientY) {
      const hit = raycastAtClient(clientX, clientY);
      if (!hit) return;
      setPendingPoint({ pitch: hit.pitch, yaw: hit.yaw });
      setSaveError(null);
      setModalOpen(true);
    }

    function handleClick(event) {
      if (!event.altKey) return;
      event.preventDefault();
      placeAt(event.clientX, event.clientY);
    }

    function handleDoubleClick(event) {
      event.preventDefault();
      placeAt(event.clientX, event.clientY);
    }

    container.addEventListener("click", handleClick);
    container.addEventListener("dblclick", handleDoubleClick);
    return () => {
      container.removeEventListener("click", handleClick);
      container.removeEventListener("dblclick", handleDoubleClick);
    };
  }, [raycastAtClient]);

  const persistHotspots = useCallback(
    async (nextHotspots) => {
      const { error: updateError } = await supabase
        .from("projects")
        .update({ hotspots: nextHotspots })
        .eq("id", projectId);
      return updateError;
    },
    [supabase, projectId]
  );

  const handleCreateHotspot = useCallback(
    async ({ title, description, tag }) => {
      if (!pendingPoint) return;
      setIsSaving(true);
      setSaveError(null);

      const newHotspot = {
        id:
          typeof crypto !== "undefined" && crypto.randomUUID
            ? crypto.randomUUID()
            : `hotspot-${Date.now()}-${Math.random().toString(16).slice(2)}`,
        pitch: Number(pendingPoint.pitch.toFixed(2)),
        yaw: Number(pendingPoint.yaw.toFixed(2)),
        title,
        description,
        tag,
      };

      const previousHotspots = hotspots;
      const nextHotspots = [...hotspots, newHotspot];

      // Optimistic update so the pin appears immediately.
      setHotspots(nextHotspots);

      const updateError = await persistHotspots(nextHotspots);

      if (updateError) {
        setHotspots(previousHotspots); // rollback
        setSaveError(updateError.message || "Could not save this hotspot.");
        setIsSaving(false);
        return;
      }

      onHotspotsChange?.(nextHotspots);
      setIsSaving(false);
      setModalOpen(false);
      setPendingPoint(null);
    },
    [pendingPoint, hotspots, persistHotspots, onHotspotsChange]
  );

  const handleDeleteHotspot = useCallback(
    async (hotspotId) => {
      const previousHotspots = hotspots;
      const nextHotspots = hotspots.filter((h) => h.id !== hotspotId);

      setDeletingId(hotspotId);
      setHotspots(nextHotspots); // optimistic

      const updateError = await persistHotspots(nextHotspots);

      if (updateError) {
        setHotspots(previousHotspots); // rollback
        setSaveError(updateError.message || "Could not delete this hotspot.");
      } else {
        onHotspotsChange?.(nextHotspots);
      }
      setDeletingId(null);
    },
    [hotspots, persistHotspots, onHotspotsChange]
  );

  const closeModal = useCallback(() => {
    if (isSaving) return;
    setModalOpen(false);
    setPendingPoint(null);
  }, [isSaving]);

  return (
    <div
      className={cn(
        "relative h-full w-full select-none overflow-hidden bg-black",
        className
      )}
    >
      <div
        ref={containerRef}
        role="application"
        aria-label="360-degree hotspot editor. Hold Alt and click, or double-click, to place a hotspot."
        className="absolute inset-0 cursor-crosshair"
      />

      {hotspots.map((hotspot) => (
        <div
          key={hotspot.id}
          ref={(el) => {
            if (el) hotspotElsRef.current.set(hotspot.id, el);
            else hotspotElsRef.current.delete(hotspot.id);
          }}
          className="absolute left-0 top-0 z-10 will-change-transform"
          style={{ opacity: 0 }}
        >
          <div className="group relative flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-full border border-amber-400/70 bg-black/70 text-[10px] font-medium text-amber-300 backdrop-blur-md">
              ●
            </span>
            <div className="pointer-events-none flex max-w-[10rem] flex-col rounded-md border border-white/10 bg-black/80 px-2 py-1 opacity-0 backdrop-blur-md transition-opacity duration-150 group-hover:pointer-events-auto group-hover:opacity-100">
              <span className="truncate text-xs text-white">{hotspot.title}</span>
              <button
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  handleDeleteHotspot(hotspot.id);
                }}
                disabled={deletingId === hotspot.id}
                className="mt-1 flex items-center gap-1 text-[11px] text-red-400 transition-colors hover:text-red-300 disabled:opacity-50"
              >
                {deletingId === hotspot.id ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <Trash2 className="h-3 w-3" />
                )}
                Remove
              </button>
            </div>
          </div>
        </div>
      ))}

      <div className="pointer-events-none absolute inset-x-0 top-4 z-10 flex justify-center">
        <div className="flex items-center gap-2 rounded-full border border-white/10 bg-black/60 px-4 py-2 text-xs text-white/70 backdrop-blur-md">
          <MousePointerClick className="h-3.5 w-3.5" />
          Hold Alt and click, or double-click, to place a hotspot
        </div>
      </div>

      {saveError && (
        <div className="absolute inset-x-4 top-16 z-10 flex items-center gap-2 rounded-md border border-red-500/30 bg-red-950/60 px-3 py-2 text-xs text-red-300 backdrop-blur-md">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          {saveError}
        </div>
      )}

      {isLoading && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-black text-white/70">
          <Loader2 className="h-6 w-6 animate-spin" />
          <p className="text-sm tracking-wide">Loading room…</p>
        </div>
      )}

      {error && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-black px-6 text-center text-white/80">
          <AlertTriangle className="h-6 w-6 text-amber-400" />
          <p className="max-w-xs text-sm">{error}</p>
        </div>
      )}

      <HotspotModal
        open={modalOpen}
        pendingPoint={pendingPoint}
        onClose={closeModal}
        onSubmit={handleCreateHotspot}
        isSaving={isSaving}
        errorMessage={saveError}
      />
    </div>
  );
}
