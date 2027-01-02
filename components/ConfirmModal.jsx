"use client";

import { useEffect, useCallback } from "react";
import { AlertTriangle, Loader2 } from "lucide-react";

/**
 * Asks before something is deleted or replaced.
 *
 * @param {Object}  props
 * @param {boolean} props.open       - Whether the modal is visible.
 * @param {string}  props.title      - Modal heading (e.g. "Delete Room").
 * @param {string}  props.message    - Descriptive text.
 * @param {string}  [props.confirmLabel="Confirm"] - Confirm button text.
 * @param {string}  [props.cancelLabel="Cancel"]   - Cancel button text.
 * @param {"danger"|"default"} [props.variant="default"] - Visual style.
 * @param {() => void} props.onConfirm  - Fires when user clicks confirm.
 * @param {() => void} props.onCancel   - Fires when user clicks cancel or Esc.
 * @param {boolean} [props.loading=false] - Shows spinner on confirm button.
 */
export default function ConfirmModal({
  open,
  title,
  message,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  variant = "default",
  onConfirm,
  onCancel,
  loading = false,
}) {
  // Close on Escape key
  const handleKeyDown = useCallback(
    (e) => {
      if (e.key === "Escape" && !loading) onCancel?.();
    },
    [loading, onCancel]
  );

  useEffect(() => {
    if (open) {
      document.addEventListener("keydown", handleKeyDown);
      // Prevent body scroll while modal is open
      document.body.style.overflow = "hidden";
    }
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = "";
    };
  }, [open, handleKeyDown]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 text-sm" role="alertdialog" aria-modal="true" aria-labelledby="confirm-modal-title" aria-describedby="confirm-modal-message">
      <div className="absolute inset-0 animate-[fadeIn_150ms_ease-out] bg-obsidian/75" onClick={() => !loading && onCancel?.()} />
      <div className="glass relative w-full max-w-[26em] animate-[scaleIn_200ms_ease-out] rounded-2xl p-6">
        <h2 id="confirm-modal-title" className="flex items-start gap-2.5 text-lg font-semibold leading-snug">
          {variant === "danger" && <AlertTriangle className="mt-[0.2em] h-[1em] w-[1em] shrink-0 text-accent" aria-hidden="true" />}{title}
        </h2>
        <p id="confirm-modal-message" className="mt-2 text-slate">{message}</p>
        <div className="mt-6 flex flex-wrap justify-end gap-2">
          <button type="button" onClick={onCancel} disabled={loading} autoFocus className="btn btn-quiet">{cancelLabel}</button>
          <button type="button" onClick={onConfirm} disabled={loading} className="btn btn-primary">{loading && <Loader2 className="animate-spin" />}{confirmLabel}</button>
        </div>
      </div>
    </div>
  );
}
