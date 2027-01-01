"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { AlertTriangle, CheckCircle2, Eye, EyeOff, Loader2 } from "lucide-react";
import { useReducedMotion } from "framer-motion";

const RoomSphere = dynamic(() => import("@/components/three/RoomSphere"), { ssr: false });

/**
 * The room beside the sign-in and password forms. You stand in the middle of
 * it while its photos are still apart; they close up as the form is completed.
 *
 * @param {Object} props
 * @param {number} props.closed  0 = photos apart, 1 = the room is complete.
 */
export function AuthShell({ closed = 0, children }) {
  const still = Boolean(useReducedMotion());
  const [flat, setFlat] = useState(false);
  const view = useRef({ open: 0.5, cutaway: 0, distance: 0, yaw: -6, pitch: -3, x: 0, y: 0, fov: 66, sun: 0 });
  const closedRef = useRef(closed);
  closedRef.current = closed;

  useEffect(() => {
    if (flat) return undefined;
    let frame = 0;
    const pointer = { x: 0, y: 0 };
    const onMove = (event) => {
      if (event.pointerType !== "mouse") return;
      pointer.x = event.clientX / window.innerWidth - 0.5;
      pointer.y = event.clientY / window.innerHeight - 0.5;
    };
    const started = performance.now();
    const tick = (time) => {
      const done = closedRef.current;
      const sway = still ? 0 : Math.sin((time - started) / 5200) * 10;
      view.current = {
        open: still ? 0 : (1 - done) * 0.5,
        cutaway: 0,
        distance: 0,
        yaw: (sway + pointer.x * 14) * (1 - done * 0.85) + 2,
        pitch: -3 - pointer.y * 7,
        x: 0, y: 0,
        fov: done >= 1 ? 50 : 68,
        sun: 0,
      };
      frame = requestAnimationFrame(tick);
    };
    window.addEventListener("pointermove", onMove);
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", onMove);
    };
  }, [flat, still]);

  return (
    <div className="flex min-h-[100svh] flex-col bg-[#050505] text-white selection:bg-[#ff9f1a] selection:text-black md:flex-row-reverse">
      <div className="relative h-[34svh] shrink-0 overflow-hidden md:h-auto md:flex-1">
        {flat ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src="/room/sample-2k.webp" alt="" className="absolute inset-0 h-full w-full object-cover" />
        ) : (
          <RoomSphere view={view} still={still} onUnavailable={() => setFlat(true)} className="absolute inset-0" />
        )}
      </div>

      <div className="relative z-10 flex flex-1 flex-col px-6 pb-10 pt-7 md:w-[min(32rem,44vw)] md:flex-none md:px-14 md:py-10">
        <Link
          href="/"
          className="self-start rounded-sm text-sm font-light uppercase tracking-[0.42em] text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#ffb31a]"
        >
          Orbinest<span className="ml-0.5 text-[#ffaa00]">°</span>
          <span className="sr-only"> home page</span>
        </Link>
        <div className="my-auto w-full max-w-sm py-9 md:py-16">{children}</div>
      </div>
    </div>
  );
}

export function AuthHeading({ title, children }) {
  return (
    <div className="mb-8">
      <h1 className="text-4xl font-light leading-tight tracking-[-0.025em] text-white md:text-5xl">{title}</h1>
      {children && <p className="mt-3 text-base leading-relaxed text-white/75">{children}</p>}
    </div>
  );
}

/** A labelled input. Password fields get a show/hide button. */
export function AuthField({ id, label, aside, type = "text", ...input }) {
  const [shown, setShown] = useState(false);
  const isPassword = type === "password";
  return (
    <div>
      <div className="mb-2 flex items-baseline justify-between gap-4">
        <label htmlFor={id} className="text-sm font-medium text-white/85">{label}</label>
        {aside}
      </div>
      <div className="relative">
        <input
          id={id}
          type={isPassword && shown ? "text" : type}
          className={`h-12 w-full rounded-md border border-white/30 bg-white/[0.06] px-4 text-base text-white transition-colors hover:border-white/50 focus:border-[#ff9f1a] focus:outline-none focus:ring-1 focus:ring-[#ff9f1a] disabled:opacity-50 ${isPassword ? "pr-12" : ""}`}
          {...input}
        />
        {isPassword && (
          <button
            type="button"
            onClick={() => setShown((v) => !v)}
            aria-label={shown ? "Hide password" : "Show password"}
            className="absolute inset-y-0 right-0 flex w-12 items-center justify-center rounded-md text-white/65 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#ffb31a]"
          >
            {shown ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        )}
      </div>
    </div>
  );
}

export function AuthMessage({ error, success }) {
  if (!error && !success) return null;
  const Icon = error ? AlertTriangle : CheckCircle2;
  return (
    <p
      role={error ? "alert" : "status"}
      className={`flex items-start gap-2.5 rounded-md px-3.5 py-3 text-sm leading-relaxed ${error ? "bg-red-950/70 text-red-200" : "bg-emerald-950/70 text-emerald-200"}`}
    >
      <Icon className="mt-0.5 h-4 w-4 shrink-0" />
      <span>{error || success}</span>
    </p>
  );
}

export function AuthButton({ busy, children, ...button }) {
  return (
    <button
      type="submit"
      disabled={busy}
      className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-[#ff9f1a] text-sm font-semibold text-black transition-colors hover:bg-[#ffb84d] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#ffb31a] disabled:opacity-70"
      {...button}
    >
      {busy && <Loader2 className="h-4 w-4 animate-spin" />}
      {children}
    </button>
  );
}

export const AUTH_LINK =
  "rounded-sm text-sm text-white/75 underline decoration-white/30 underline-offset-4 transition-colors hover:text-white hover:decoration-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#ffb31a] disabled:opacity-50";
