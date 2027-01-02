'use client';

import React, { useState, useEffect, useCallback, useRef, createContext, useContext } from 'react';
import { AlertTriangle, CheckCircle2, Info, X, WifiOff } from 'lucide-react';

/**
 * Toast notification system per §6.7:
 * - Transient (auto-dismiss 4s) for recoverable issues
 * - Supports error, warning, info, success variants
 * - Non-blocking — never prevents user interaction
 */

const ToastContext = createContext(null);

const ICONS = { error: AlertTriangle, warning: AlertTriangle, info: Info, success: CheckCircle2, offline: WifiOff };

const AUTO_DISMISS_MS = 4000;

let toastIdCounter = 0;

function ToastItem({ toast, onDismiss }) {
  const Icon = ICONS[toast.variant] ?? Info;

  useEffect(() => {
    if (toast.persistent) return;
    const timer = setTimeout(() => onDismiss(toast.id), toast.duration ?? AUTO_DISMISS_MS);
    return () => clearTimeout(timer);
  }, [toast, onDismiss]);

  return (
    <div role="alert" className="glass animate-toast-in pointer-events-auto flex max-w-[30em] items-start gap-2.5 rounded-xl px-4 py-3 text-sm">
      <Icon className="mt-[0.2em] h-[1.1em] w-[1.1em] shrink-0 text-accent" />
      <span className="flex-1">{toast.message}</span>
      <button type="button" onClick={() => onDismiss(toast.id)} className="-m-2 flex h-9 w-9 shrink-0 items-center justify-center text-slate hover:text-alabaster" aria-label="Dismiss"><X className="h-4 w-4" /></button>
    </div>
  );
}

/**
 * ToastProvider — wrap at the layout level. Provides `useToast()` to children.
 */
export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);

  const addToast = useCallback(
    /**
     * @param {string} message
     * @param {'error'|'warning'|'info'|'success'|'offline'} [variant='info']
     * @param {{ persistent?: boolean, duration?: number, id?: string }} [options]
     */
    (message, variant = 'info', options = {}) => {
      const id = options.id ?? `toast-${++toastIdCounter}`;
      setToasts((prev) => {
        // Dedupe by id — if a toast with the same id exists, update it
        const existing = prev.findIndex((t) => t.id === id);
        const newToast = { id, message, variant, ...options };
        if (existing >= 0) {
          const next = [...prev];
          next[existing] = newToast;
          return next;
        }
        // Max 5 toasts visible at once
        const trimmed = prev.length >= 5 ? prev.slice(1) : prev;
        return [...trimmed, newToast];
      });
      return id;
    },
    [],
  );

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const dismissAll = useCallback(() => {
    setToasts([]);
  }, []);

  const contextValue = useRef({ addToast, dismissToast, dismissAll });
  contextValue.current = { addToast, dismissToast, dismissAll };

  return (
    <ToastContext.Provider value={contextValue.current}>
      {children}
      {/* Fixed overlay. Taps pass through it to the page. */}
      {toasts.length > 0 && (
        <div className="pointer-events-none fixed inset-x-0 top-0 z-[9999] flex flex-col items-center gap-2 p-4" style={{ paddingTop: "var(--safe-top)" }}>
          {toasts.map((toast) => (
            <ToastItem key={toast.id} toast={toast} onDismiss={dismissToast} />
          ))}
        </div>
      )}
    </ToastContext.Provider>
  );
}

/**
 * Hook to access the toast notification system.
 * Must be used within a <ToastProvider>.
 *
 * @returns {{ addToast, dismissToast, dismissAll }}
 */
export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    // Fallback for components rendered outside of ToastProvider
    // (e.g. during SSR or in isolated test environments)
    return {
      addToast: (msg, variant) => console.warn('[Toast]', variant, msg),
      dismissToast: () => {},
      dismissAll: () => {},
    };
  }
  return ctx;
}
