"use client";

import { Suspense, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  KeyRound,
  Loader2,
  LockKeyhole,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";

function LoginForm() {
  const searchParams = useSearchParams();
  const supabase = useMemo(() => createClient(), []);

  const [mode, setMode] = useState(
    searchParams.get("mode") === "reset" ? "reset" : "login"
  );
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState(
    searchParams.get("error") === "not_authorized"
      ? "That account isn't authorized as an Orbinest admin."
      : null
  );
  const [successMessage, setSuccessMessage] = useState(
    searchParams.get("reset") === "success"
      ? "Password updated successfully. Sign in with your new password."
      : null
  );

  function switchMode(nextMode) {
    setMode(nextMode);
    setError(null);
    setSuccessMessage(null);
  }

  async function handleLoginSubmit(event) {
    event.preventDefault();
    setError(null);
    setSuccessMessage(null);
    setIsSubmitting(true);

    const { error: signInError } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });

    if (signInError) {
      setError(signInError.message);
      setIsSubmitting(false);
      return;
    }

    const next = searchParams.get("next") || "/admin/projects";
    window.location.href = next;
  }

  async function handleResetSubmit(event) {
    event.preventDefault();
    setError(null);
    setSuccessMessage(null);

    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail) {
      setError("Please enter your registered email address.");
      return;
    }

    setIsSubmitting(true);

    try {
      const checkResponse = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: trimmedEmail }),
      });

      const checkPayload = await checkResponse.json().catch(() => ({}));
      if (!checkResponse.ok) {
        setError(
          checkPayload?.error ||
            "Only registered users can request a password reset link."
        );
        setIsSubmitting(false);
        return;
      }

      const redirectTo = `${window.location.origin}/auth/callback`;
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(
        trimmedEmail,
        { redirectTo }
      );

      if (resetError) {
        setError(resetError.message);
        setIsSubmitting(false);
        return;
      }

      setSuccessMessage(
        `Password reset link sent to ${trimmedEmail}. Check your inbox and open the link in this browser.`
      );
    } catch {
      setError("Network error while requesting password reset. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  }

  const isResetMode = mode === "reset";

  return (
    <div className="flex min-h-screen items-center justify-center bg-black px-6">
      {/* Back to Home Button */}
      <a
        href="/"
        className="absolute left-4 top-4 flex items-center gap-2 rounded-md border border-white/15 bg-black/40 px-3 py-2 text-sm text-white/70 transition-colors hover:bg-white/10 hover:text-white"
      >
        <ArrowLeft className="h-4 w-4" />
        Back
      </a>

      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full border border-white/15">
            {isResetMode ? (
              <KeyRound className="h-4 w-4 text-white/60" />
            ) : (
              <LockKeyhole className="h-4 w-4 text-white/60" />
            )}
          </div>
          <p className="mt-4 text-xs uppercase tracking-[0.2em] text-white/40">
            Orbinest°
          </p>
          <h1 className="mt-1 text-xl font-medium text-white">
            {isResetMode ? "Reset password" : "Admin sign in"}
          </h1>
          {isResetMode && (
            <p className="mt-2 text-xs text-white/50">
              Enter your registered email address to receive a password reset
              link.
            </p>
          )}
        </div>

        {isResetMode ? (
          <form onSubmit={handleResetSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="reset-email"
                className="mb-1.5 block text-xs uppercase tracking-wide text-white/50"
              >
                Registered email
              </label>
              <input
                id="reset-email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                disabled={isSubmitting}
                className="w-full rounded-md border border-white/15 bg-black/40 px-3 py-2.5 text-sm text-white placeholder:text-white/30 focus:border-white/40 focus:outline-none disabled:opacity-50"
              />
            </div>

            {error && (
              <div className="flex items-start gap-2 rounded-md border border-red-500/30 bg-red-950/30 px-3 py-2 text-xs text-red-300">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                {error}
              </div>
            )}

            {successMessage && (
              <div className="flex items-start gap-2 rounded-md border border-emerald-500/30 bg-emerald-950/30 px-3 py-2 text-xs text-emerald-300">
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                {successMessage}
              </div>
            )}

            <button
              type="submit"
              disabled={isSubmitting}
              className="flex w-full items-center justify-center gap-2 rounded-md bg-white px-4 py-2.5 text-sm font-medium text-black transition-opacity hover:opacity-90 disabled:opacity-60"
            >
              {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
              {isSubmitting ? "Sending reset link…" : "Send reset link"}
            </button>

            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => switchMode("login")}
              className="w-full py-1 text-center text-xs text-white/50 transition-colors hover:text-white disabled:opacity-50"
            >
              Back to sign in
            </button>
          </form>
        ) : (
          <form onSubmit={handleLoginSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="email"
                className="mb-1.5 block text-xs uppercase tracking-wide text-white/50"
              >
                Email
              </label>
              <input
                id="email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                disabled={isSubmitting}
                className="w-full rounded-md border border-white/15 bg-black/40 px-3 py-2.5 text-sm text-white placeholder:text-white/30 focus:border-white/40 focus:outline-none disabled:opacity-50"
              />
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label
                  htmlFor="password"
                  className="block text-xs uppercase tracking-wide text-white/50"
                >
                  Password
                </label>
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => switchMode("reset")}
                  className="text-xs text-white/50 transition-colors hover:text-white disabled:opacity-50"
                >
                  Forgot password?
                </button>
              </div>
              <input
                id="password"
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                disabled={isSubmitting}
                className="w-full rounded-md border border-white/15 bg-black/40 px-3 py-2.5 text-sm text-white placeholder:text-white/30 focus:border-white/40 focus:outline-none disabled:opacity-50"
              />
            </div>

            {error && (
              <div className="flex items-start gap-2 rounded-md border border-red-500/30 bg-red-950/30 px-3 py-2 text-xs text-red-300">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                {error}
              </div>
            )}

            {successMessage && (
              <div className="flex items-start gap-2 rounded-md border border-emerald-500/30 bg-emerald-950/30 px-3 py-2 text-xs text-emerald-300">
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                {successMessage}
              </div>
            )}

            <button
              type="submit"
              disabled={isSubmitting}
              className="flex w-full items-center justify-center gap-2 rounded-md bg-white px-4 py-2.5 text-sm font-medium text-black transition-opacity hover:opacity-90 disabled:opacity-60"
            >
              {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
              {isSubmitting ? "Signing in…" : "Sign in"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

export default function AdminLoginPage() {
  return (
    <Suspense fallback={null}>
      <LoginForm />
    </Suspense>
  );
}
