"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Loader2, MapPin, Trash2 } from "lucide-react";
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
 *   - A tap while `placing`, a double-click, or Alt+Click on the sphere
 *     raycasts the hit point and converts it to (pitch, yaw)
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
 * @param {string} [props.previewUrl]  Small picture shown while the panorama loads.
 * @param {boolean} [props.placing]    True: the next tap names a material.
 * @param {(placing: boolean) => void} [props.onPlacingChange]
 * @param {boolean} [props.quiet]      Leave the instructions to the screen around it.
 * @param {string} [props.className]
 */
export default function Admin360Editor({
  projectId,
  panoramaUrl,
  initialHotspots = [],
  onHotspotsChange,
  previewUrl,
  placing = false,
  onPlacingChange,
  quiet = false,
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

  const { isLoading, error, subscribeFrame, redraw, project, raycastAtClient } =
    usePanoramaEngine({ containerRef, panoramaUrl, previewUrl });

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
  useEffect(redraw, [hotspots, redraw]); // a new pin has to be put in its place even if nothing moves

  const placingRef = useRef(placing);
  placingRef.current = placing;
  const doneRef = useRef(onPlacingChange);
  doneRef.current = onPlacingChange;

  // Where a new material goes.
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

    let from = null;
    function handleDown(event) { from = { x: event.clientX, y: event.clientY }; }
    function handleClick(event) {
      const still = !from || Math.hypot(event.clientX - from.x, event.clientY - from.y) < 8; // a drag also ends in a click
      if (!still || !(event.altKey || placingRef.current)) return;
      event.preventDefault();
      placeAt(event.clientX, event.clientY);
    }

    function handleDoubleClick(event) {
      event.preventDefault();
      placeAt(event.clientX, event.clientY);
    }

    container.addEventListener("pointerdown", handleDown, true);
    container.addEventListener("click", handleClick);
    container.addEventListener("dblclick", handleDoubleClick);
    return () => {
      container.removeEventListener("pointerdown", handleDown, true);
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
        setSaveError("The material was not saved. Check your connection and try again.");
        setIsSaving(false);
        return;
      }

      onHotspotsChange?.(nextHotspots);
      setIsSaving(false);
      setModalOpen(false);
      setPendingPoint(null);
      doneRef.current?.(false);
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
        setSaveError("The material is still there. Try again.");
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
    <div className={cn("relative h-full w-full select-none overflow-hidden bg-obsidian text-sm", className)}>
      <div
        ref={containerRef}
        role="application"
        aria-label="Panorama of the room. Double-click a material to name it."
        className={cn("absolute inset-0", placing && "[&_canvas]:!cursor-crosshair")}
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
          <details className="group relative">
            <summary aria-label={hotspot.title} className="flex h-11 w-11 cursor-pointer list-none items-center justify-center rounded-full [&::-webkit-details-marker]:hidden">
              <span className="h-3 w-3 rounded-full bg-accent shadow-[0_0_0_4px_rgb(249_115_22_/_0.28),0_0_0_5px_rgb(244_244_245_/_0.85)]" />
            </summary>
            <div className="glass absolute left-1/2 top-12 z-20 w-max max-w-[15rem] -translate-x-1/2 rounded-xl px-4 py-3">
              <p className="font-semibold leading-snug">{hotspot.title}</p>
              {hotspot.description && <p className="mt-1 text-xs text-slate">{hotspot.description}</p>}
              <button type="button" onClick={() => handleDeleteHotspot(hotspot.id)} disabled={deletingId === hotspot.id} className="btn btn-text -mb-2 -ml-2 mt-1">
                {deletingId === hotspot.id ? <Loader2 className="animate-spin" /> : <Trash2 />}Remove
              </button>
            </div>
          </details>
        </div>
      ))}

      {!quiet && !error && !isLoading && (
        <div className="pointer-events-none absolute inset-x-4 z-10 flex flex-col items-center gap-3" style={{ bottom: "var(--safe-bottom)" }}>
          {placing && <p className="text-lg font-semibold [text-shadow:0_1px_12px_#09090B]" aria-live="polite">Tap the material you want to name.</p>}
          <button type="button" onClick={() => onPlacingChange?.(!placing)} className={`btn pointer-events-auto ${placing ? "btn-quiet glass" : "btn-primary"}`}>{!placing && <MapPin />}{placing ? "Cancel" : "Add Material Hotspot"}</button>
        </div>
      )}

      {saveError && !modalOpen && <p role="alert" className="notice glass absolute inset-x-4 top-4 z-10 mx-auto max-w-[34em]"><AlertTriangle />{saveError}</p>}

      {isLoading && <p role="status" className="absolute inset-0 z-20 flex items-center justify-center gap-3 bg-obsidian text-slate"><Loader2 className="h-5 w-5 animate-spin" />Loading the room</p>}
      {error && <p role="alert" className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-obsidian px-6 text-center"><AlertTriangle className="h-6 w-6 text-accent" />{error}</p>}

      <HotspotModal open={modalOpen} pendingPoint={pendingPoint} onClose={closeModal} onSubmit={handleCreateHotspot} isSaving={isSaving} errorMessage={saveError} />
    </div>
  );
}
