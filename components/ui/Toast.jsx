'use client';

import React, { useState, useEffect, useCallback, useRef, createContext, useContext } from 'react';
import { AlertTriangle, CheckCircle2, Info, X, WifiOff } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * Toast notification system per §6.7:
 * - Transient (auto-dismiss 4s) for recoverable issues
 * - Supports error, warning, info, success variants
 * - Non-blocking — never prevents user interaction
 */

const ToastContext = createContext(null);

const TOAST_VARIANTS = {
  error: {
    icon: AlertTriangle,
    bg: 'bg-red-950/90 border-red-500/40',
    iconColor: 'text-red-400',
    textColor: 'text-red-100',
  },
  warning: {
    icon: AlertTriangle,
    bg: 'bg-amber-950/90 border-amber-500/40',
    iconColor: 'text-amber-400',
    textColor: 'text-amber-100',
  },
  info: {
    icon: Info,
    bg: 'bg-blue-950/90 border-blue-500/40',
    iconColor: 'text-blue-400',
    textColor: 'text-blue-100',
  },
  success: {
    icon: CheckCircle2,
    bg: 'bg-emerald-950/90 border-emerald-500/40',
    iconColor: 'text-emerald-400',
    textColor: 'text-emerald-100',
  },
  offline: {
    icon: WifiOff,
    bg: 'bg-neutral-900/95 border-neutral-500/40',
    iconColor: 'text-neutral-400',
    textColor: 'text-neutral-200',
  },
};

const AUTO_DISMISS_MS = 4000;

let toastIdCounter = 0;

function ToastItem({ toast, onDismiss }) {
  const variant = TOAST_VARIANTS[toast.variant] ?? TOAST_VARIANTS.info;
  const Icon = variant.icon;

  useEffect(() => {
    if (toast.persistent) return;
    const timer = setTimeout(() => onDismiss(toast.id), toast.duration ?? AUTO_DISMISS_MS);
    return () => clearTimeout(timer);
  }, [toast, onDismiss]);

  return (
    <div
      role="alert"
      className={cn(
        'pointer-events-auto flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs backdrop-blur-md shadow-2xl',
        'animate-toast-in',
        variant.bg,
      )}
    >
      <Icon className={cn('mt-0.5 h-3.5 w-3.5 shrink-0', variant.iconColor)} />
      <span className={cn('flex-1 leading-relaxed', variant.textColor)}>
        {toast.message}
      </span>
      <button
        type="button"
        onClick={() => onDismiss(toast.id)}
        className="shrink-0 p-0.5 text-white/40 transition-colors hover:text-white/80"
        aria-label="Dismiss"
      >
        <X className="h-3 w-3" />
      </button>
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
      {/* Toast container — fixed overlay, pointer-events-none so it doesn't block UI */}
      {toasts.length > 0 && (
        <div className="pointer-events-none fixed inset-x-0 top-0 z-[9999] flex flex-col items-center gap-2 p-4 pt-safe">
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
