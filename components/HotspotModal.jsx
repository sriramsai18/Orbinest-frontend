"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, Loader2 } from "lucide-react";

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
      setValidationError("Give the material a name.");
      return;
    }
    setValidationError(null);
    onSubmit({
      title: trimmedTitle,
      description: description.trim(),
      tag: tag.trim(),
    });
  }

  const field = (value, set) => ({ value, onChange: (event) => set(event.target.value), disabled: isSaving, className: "field" });

  // Outside the panorama, so nothing drawn over the panorama can cover it.
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-obsidian/70 p-4 text-sm sm:items-center" role="dialog" aria-modal="true" aria-labelledby="hotspot-modal-title" onClick={() => !isSaving && onClose()}>
      <form className="glass max-h-full w-full max-w-[28em] space-y-5 overflow-y-auto rounded-2xl p-6" onClick={(event) => event.stopPropagation()} onSubmit={handleSubmit} noValidate>
        <h2 id="hotspot-modal-title" className="text-xl font-medium">What is it?</h2>
        <div>
          <label htmlFor="hotspot-title" className="label">Material or piece</label>
          <input id="hotspot-title" ref={titleInputRef} type="text" placeholder="Burma teak, matt oil" {...field(title, setTitle)} />
        </div>
        <div>
          <label htmlFor="hotspot-description" className="label">Details</label>
          <textarea id="hotspot-description" rows={3} placeholder="18 mm veneer on marine ply, grain runs upwards" {...field(description, setDescription)} />
        </div>
        <div>
          <label htmlFor="hotspot-tag" className="label">Supplier or price <span className="font-normal text-slate">(optional)</span></label>
          <input id="hotspot-tag" type="text" {...field(tag, setTag)} />
        </div>
        {(validationError || errorMessage) && <p role="alert" className="notice"><AlertTriangle />{validationError || errorMessage}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} disabled={isSaving} className="btn btn-text">Cancel</button>
          <button type="submit" disabled={isSaving} className="btn btn-primary">{isSaving && <Loader2 className="animate-spin" />}{isSaving ? "Saving" : "Save"}</button>
        </div>
      </form>
    </div>,
    document.body
  );
}
