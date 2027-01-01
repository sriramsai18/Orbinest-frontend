"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2, MapPin, X } from "lucide-react";

/**
 * HotspotModal
 * ------------
 * Collects title / description / tag metadata for a hotspot the admin just
 * placed via raycasting. Purely presentational + local form state — the
 * caller (Admin360Editor) owns the pending (pitch, yaw) and the Supabase
 * mutation.
 *
 * @param {Object} props
 * @param {boolean} props.open
 * @param {{ pitch: number, yaw: number } | null} props.pendingPoint
 * @param {() => void} props.onClose
 * @param {(data: { title: string, description: string, tag: string }) => void} props.onSubmit
 * @param {boolean} [props.isSaving=false]
 * @param {string | null} [props.errorMessage=null]
 */
export default function HotspotModal({
  open,
  pendingPoint,
  onClose,
  onSubmit,
  isSaving = false,
  errorMessage = null,
}) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [tag, setTag] = useState("");
  const [validationError, setValidationError] = useState(null);
  const titleInputRef = useRef(null);

  // Reset the form each time the modal opens for a new point.
  useEffect(() => {
    if (open) {
      setTitle("");
      setDescription("");
      setTag("");
      setValidationError(null);
      const timeout = setTimeout(() => titleInputRef.current?.focus(), 50);
      return () => clearTimeout(timeout);
    }
    return undefined;
  }, [open, pendingPoint]);

  useEffect(() => {
    if (!open) return undefined;
    function onKeyDown(event) {
      if (event.key === "Escape" && !isSaving) onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, isSaving, onClose]);

  if (!open || !pendingPoint) return null;

  function handleSubmit(event) {
    event.preventDefault();
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setValidationError("Give this hotspot a title.");
      return;
    }
    setValidationError(null);
    onSubmit({
      title: trimmedTitle,
      description: description.trim(),
      tag: tag.trim(),
    });
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="hotspot-modal-title"
      onClick={() => !isSaving && onClose()}
    >
      <div
        className="w-full max-w-sm rounded-xl border border-white/10 bg-neutral-950 p-6 shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2
              id="hotspot-modal-title"
              className="text-base font-medium text-white"
            >
              New hotspot
            </h2>
            <p className="mt-1 flex items-center gap-1.5 text-xs text-white/40">
              <MapPin className="h-3.5 w-3.5" />
              pitch {pendingPoint.pitch.toFixed(1)}°, yaw{" "}
              {pendingPoint.yaw.toFixed(1)}°
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            aria-label="Cancel"
            className="shrink-0 text-white/40 transition-colors hover:text-white disabled:opacity-40"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form className="mt-5 space-y-4" onSubmit={handleSubmit}>
          <div>
            <label
              htmlFor="hotspot-title"
              className="mb-1.5 block text-xs uppercase tracking-wide text-white/50"
            >
              Title
            </label>
            <input
              id="hotspot-title"
              ref={titleInputRef}
              type="text"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="Italian marble console"
              disabled={isSaving}
              className="w-full rounded-md border border-white/15 bg-black/40 px-3 py-2 text-sm text-white placeholder:text-white/30 focus:border-white/40 focus:outline-none disabled:opacity-50"
            />
          </div>

          <div>
            <label
              htmlFor="hotspot-description"
              className="mb-1.5 block text-xs uppercase tracking-wide text-white/50"
            >
              Description
            </label>
            <textarea
              id="hotspot-description"
              rows={3}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="Hand-carved console table sourced from Carrara, Italy."
              disabled={isSaving}
              className="w-full resize-none rounded-md border border-white/15 bg-black/40 px-3 py-2 text-sm text-white placeholder:text-white/30 focus:border-white/40 focus:outline-none disabled:opacity-50"
            />
          </div>

          <div>
            <label
              htmlFor="hotspot-tag"
              className="mb-1.5 block text-xs uppercase tracking-wide text-white/50"
            >
              Tag / price (optional)
            </label>
            <input
              id="hotspot-tag"
              type="text"
              value={tag}
              onChange={(event) => setTag(event.target.value)}
              placeholder="$4,200"
              disabled={isSaving}
              className="w-full rounded-md border border-white/15 bg-black/40 px-3 py-2 text-sm text-white placeholder:text-white/30 focus:border-white/40 focus:outline-none disabled:opacity-50"
            />
          </div>

          {(validationError || errorMessage) && (
            <p className="text-xs text-red-400">
              {validationError || errorMessage}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving}
              className="rounded-md px-3 py-2 text-sm text-white/60 transition-colors hover:text-white disabled:opacity-40"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="flex items-center gap-2 rounded-md bg-white px-4 py-2 text-sm font-medium text-black transition-opacity hover:opacity-90 disabled:opacity-60"
            >
              {isSaving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {isSaving ? "Saving…" : "Save hotspot"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
