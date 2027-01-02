"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AlertTriangle, Check, Eye, EyeOff, Loader2 } from "lucide-react";
import "./auth.css";

const COLUMNS = 6, ROWS = 4;
/** Each photo of the wall leans its own way while the wall is open. Fixed numbers, so server and browser agree. */
const TILES = Array.from({ length: COLUMNS * ROWS }, (_, i) => {
  const c = i % COLUMNS, r = Math.floor(i / COLUMNS), noise = (n) => { const v = Math.sin((i + 1) * n) * 43758.5453; return v - Math.floor(v) - 0.5; };
  return {
    "--c": c, "--r": r,
    "--x": `${((c - (COLUMNS - 1) / 2) * 7 + noise(12.9) * 10).toFixed(1)}%`, "--y": `${((r - (ROWS - 1) / 2) * 9 + noise(78.2) * 12).toFixed(1)}%`,
    "--z": `${Math.round(noise(39.4) * 260 - 60)}px`, "--rx": `${(noise(93.9) * 16).toFixed(1)}deg`, "--ry": `${(noise(67.3) * 22).toFixed(1)}deg`,
  };
});

/**
 * The room beside the sign-in and password forms: one picture in 24 pieces that
 * close up as the form is filled in. CSS only, so this page loads no 3D code.
 *
 * @param {Object} props
 * @param {number} props.closed  0 = pieces apart, 1 = the picture is whole.
 */
export function AuthShell({ closed = 0, children }) {
  const wall = useRef(null);
  useEffect(() => {
    let frame = 0;
    const onMove = (event) => {
      if (event.pointerType !== "mouse" || frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        wall.current?.style.setProperty("--tilt-y", `${((event.clientX / window.innerWidth - 0.5) * 7).toFixed(2)}deg`);
        wall.current?.style.setProperty("--tilt-x", `${((0.5 - event.clientY / window.innerHeight) * 5).toFixed(2)}deg`);
      });
    };
    window.addEventListener("pointermove", onMove);
    return () => { cancelAnimationFrame(frame); window.removeEventListener("pointermove", onMove); };
  }, []);

  return (
    <div className="auth">
      <div className="auth-stage" aria-hidden="true">
        <div ref={wall} className="auth-wall" style={{ "--open": Math.max(0, 1 - closed) }}>
          {TILES.map((style, i) => <i key={i} style={style} />)}
        </div>
      </div>
      <div className="auth-panel">
        <Link href="/" className="wordmark self-start text-sm">Orbinest<span>°</span><span className="sr-only"> home page</span></Link>
        <div className="my-auto w-full max-w-[26em] py-9 text-sm md:py-16">{children}</div>
      </div>
    </div>
  );
}

export function AuthHeading({ title, children }) {
  return (
    <div className="mb-8">
      <h1 className="text-3xl font-medium tracking-[-0.025em]">{title}</h1>
      {children && <p className="mt-3 text-base text-slate">{children}</p>}
    </div>
  );
}

/** A labelled input. Password fields get a show/hide button. */
export function AuthField({ id, label, type = "text", ...input }) {
  const [shown, setShown] = useState(false);
  const isPassword = type === "password";
  return (
    <div>
      <label htmlFor={id} className="label">{label}</label>
      <div className="relative">
        <input id={id} type={isPassword && shown ? "text" : type} className={`field ${isPassword ? "pr-12" : ""}`} {...input} />
        {isPassword && (
          <button
            type="button" onClick={() => setShown((v) => !v)} aria-label={shown ? "Hide password" : "Show password"}
            className="absolute inset-y-0 right-0 flex w-12 items-center justify-center rounded-lg text-slate hover:text-alabaster"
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
  const Icon = error ? AlertTriangle : Check;
  return <p role={error ? "alert" : "status"} className="notice"><Icon /><span>{error || success}</span></p>;
}

export function AuthButton({ busy, children, ...button }) {
  return (
    <button type="submit" disabled={busy} className="btn btn-primary min-h-[48px] w-full" {...button}>
      {busy && <Loader2 className="animate-spin" />}
      {children}
    </button>
  );
}

export const AUTH_LINK = "btn btn-text underline decoration-slate/50 underline-offset-4";
