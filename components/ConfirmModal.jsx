"use client";

import { useEffect, useCallback } from "react";
import { AlertTriangle, X } from "lucide-react";

/**
 * ConfirmModal — a styled confirmation dialog that replaces window.confirm().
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

  const isDanger = variant === "danger";

  return (
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
    >
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/70 backdrop-blur-sm animate-[fadeIn_150ms_ease-out]"
        onClick={() => !loading && onCancel?.()}
      />

      {/* Card */}
      <div className="relative w-full max-w-sm rounded-2xl border border-white/10 bg-neutral-900/95 backdrop-blur-xl shadow-2xl shadow-black/60 animate-[scaleIn_200ms_ease-out]">
        {/* Close button */}
        <button
          type="button"
          onClick={() => !loading && onCancel?.()}
          className="absolute right-3 top-3 rounded-full p-1 text-white/40 transition-colors hover:text-white/70"
          aria-label="Close"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="px-6 pt-6 pb-5">
          {/* Icon */}
          <div
            className={`mx-auto flex h-11 w-11 items-center justify-center rounded-full ${
              isDanger
                ? "bg-red-500/10 text-red-400"
                : "bg-amber-500/10 text-amber-400"
            }`}
          >
            <AlertTriangle className="h-5 w-5" />
          </div>

          {/* Title */}
          <h3
            id="confirm-modal-title"
            className="mt-4 text-center text-base font-semibold text-white"
          >
            {title}
          </h3>

          {/* Message */}
          <p className="mt-2 text-center text-sm leading-relaxed text-white/50">
            {message}
          </p>
        </div>

        {/* Action buttons */}
        <div className="flex gap-3 border-t border-white/5 px-6 py-4">
          <button
            type="button"
            onClick={onCancel}
            disabled={loading}
            className="flex-1 rounded-lg border border-white/10 bg-white/5 px-4 py-2.5 text-sm font-medium text-white/70 transition-all hover:bg-white/10 hover:text-white disabled:opacity-50"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={loading}
            className={`flex-1 rounded-lg px-4 py-2.5 text-sm font-medium transition-all disabled:opacity-60 ${
              isDanger
                ? "bg-red-500/90 text-white hover:bg-red-500 shadow-lg shadow-red-500/20"
                : "bg-white text-black hover:opacity-90"
            }`}
          >
            {loading ? (
              <span className="flex items-center justify-center gap-2">
                <svg
                  className="h-4 w-4 animate-spin"
                  viewBox="0 0 24 24"
                  fill="none"
                >
                  <circle
                    cx="12"
                    cy="12"
                    r="10"
                    stroke="currentColor"
                    strokeWidth="3"
                    strokeLinecap="round"
                    className="opacity-25"
                  />
                  <path
                    d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
                    fill="currentColor"
                    className="opacity-75"
                  />
                </svg>
                {confirmLabel}…
              </span>
            ) : (
              confirmLabel
            )}
          </button>
        </div>
      </div>

    </div>
  );
}
