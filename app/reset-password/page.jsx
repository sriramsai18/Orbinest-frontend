"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  KeyRound,
  Loader2,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";

function ResetPasswordForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const supabase = useMemo(() => createClient(), []);

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [checkingSession, setCheckingSession] = useState(true);
  const [hasSession, setHasSession] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [updated, setUpdated] = useState(false);

  useEffect(() => {
    let active = true;

    const urlError = searchParams.get("error");
    const urlErrorDesc = searchParams.get("error_description");
    if (urlError) {
      setError(
        urlErrorDesc ||
          "This password reset link is invalid or has expired. Please request a new one."
      );
      setHasSession(false);
      setCheckingSession(false);
      return;
    }

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      if (
        (event === "PASSWORD_RECOVERY" ||
          event === "SIGNED_IN" ||
          event === "INITIAL_SESSION") &&
        session?.user
      ) {
        setHasSession(true);
        setCheckingSession(false);
      }
    });

    async function verifyRecoverySession() {
      try {
        const code = searchParams.get("code");
        const tokenHash = searchParams.get("token_hash");
        const type = searchParams.get("type");

        if (code) {
          const { error: exchangeError } =
            await supabase.auth.exchangeCodeForSession(code);
          if (exchangeError && active) {
            setError(
              exchangeError.message ||
                "This password reset link is invalid or has expired."
            );
            setCheckingSession(false);
            return;
          }
        } else if (tokenHash && type) {
          const { error: otpError } = await supabase.auth.verifyOtp({
            token_hash: tokenHash,
            type,
          });
          if (otpError && active) {
            setError(
              otpError.message ||
                "This password reset link is invalid or has expired."
            );
            setCheckingSession(false);
            return;
          }
        }

        const {
          data: { user },
        } = await supabase.auth.getUser();

        if (!active) return;
        if (user) {
          setHasSession(true);
        } else {
          setError(
            "Your reset session is missing or expired. Please request a new password reset link."
          );
        }
      } catch (err) {
        if (active) {
          setError(err?.message || "Unable to verify reset link.");
        }
      } finally {
        if (active) {
          setCheckingSession(false);
        }
      }
    }

    verifyRecoverySession();

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [searchParams, supabase]);

  async function handleSubmit(event) {
    event.preventDefault();
    setError(null);

    if (password.length < 6) {
      setError("Password must be at least 6 characters long.");
      return;
    }

    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setIsSubmitting(true);
    const { error: updateError } = await supabase.auth.updateUser({ password });

    if (updateError) {
      setError(updateError.message);
      setIsSubmitting(false);
      return;
    }

    await supabase.auth.signOut();
    setUpdated(true);
    setIsSubmitting(false);
    router.replace("/admin/login?reset=success");
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-black px-6">
      <a
        href="/admin/login"
        className="absolute left-4 top-4 flex items-center gap-2 rounded-md border border-white/15 bg-black/40 px-3 py-2 text-sm text-white/70 transition-colors hover:bg-white/10 hover:text-white"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to sign in
      </a>

      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full border border-white/15">
            <KeyRound className="h-4 w-4 text-white/60" />
          </div>
          <p className="mt-4 text-xs uppercase tracking-[0.2em] text-white/40">
            Orbinest°
          </p>
          <h1 className="mt-1 text-xl font-medium text-white">
            Set new password
          </h1>
        </div>

        {checkingSession ? (
          <div className="flex flex-col items-center gap-3 rounded-md border border-white/10 bg-black/40 px-4 py-8 text-center text-sm text-white/60">
            <Loader2 className="h-5 w-5 animate-spin text-white/60" />
            Verifying reset link…
          </div>
        ) : updated ? (
          <div className="flex items-start gap-2 rounded-md border border-emerald-500/30 bg-emerald-950/30 px-3 py-3 text-xs text-emerald-300">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <span>Password updated. Redirecting to sign in…</span>
          </div>
        ) : !hasSession ? (
          <div className="space-y-4">
            <div className="flex items-start gap-2 rounded-md border border-red-500/30 bg-red-950/30 px-3 py-3 text-xs text-red-300">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                {error ||
                  "This password reset link is invalid or has expired."}
              </span>
            </div>
            <a
              href="/admin/login?mode=reset"
              className="flex w-full items-center justify-center rounded-md bg-white px-4 py-2.5 text-sm font-medium text-black transition-opacity hover:opacity-90"
            >
              Request a new reset link
            </a>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="new-password"
                className="mb-1.5 block text-xs uppercase tracking-wide text-white/50"
              >
                New password
              </label>
              <input
                id="new-password"
                type="password"
                autoComplete="new-password"
                required
                minLength={6}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                disabled={isSubmitting}
                className="w-full rounded-md border border-white/15 bg-black/40 px-3 py-2.5 text-sm text-white placeholder:text-white/30 focus:border-white/40 focus:outline-none disabled:opacity-50"
              />
            </div>

            <div>
              <label
                htmlFor="confirm-password"
                className="mb-1.5 block text-xs uppercase tracking-wide text-white/50"
              >
                Confirm password
              </label>
              <input
                id="confirm-password"
                type="password"
                autoComplete="new-password"
                required
                minLength={6}
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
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

            <button
              type="submit"
              disabled={isSubmitting}
              className="flex w-full items-center justify-center gap-2 rounded-md bg-white px-4 py-2.5 text-sm font-medium text-black transition-opacity hover:opacity-90 disabled:opacity-60"
            >
              {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
              {isSubmitting ? "Updating password…" : "Update password"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={null}>
      <ResetPasswordForm />
    </Suspense>
  );
}
