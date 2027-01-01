"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Loader2 } from "lucide-react";
import { AUTH_LINK, AuthButton, AuthField, AuthHeading, AuthMessage, AuthShell } from "@/components/AuthShell";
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

  const matches = password.length >= 6 && password === confirmPassword;

  return (
    <AuthShell closed={updated ? 1 : (password.length >= 6 ? 0.45 : 0) + (matches ? 0.4 : 0)}>
      {checkingSession ? (
        <p role="status" className="flex items-center gap-3 text-white/75">
          <Loader2 className="h-5 w-5 animate-spin" />
          Checking your link
        </p>
      ) : updated ? (
        <AuthMessage success="Password saved. Taking you to sign in." />
      ) : !hasSession ? (
        <>
          <AuthHeading title="This link has expired">{error || "Reset links work once and only for a short time."}</AuthHeading>
          <a href="/admin/login?mode=reset" className={AUTH_LINK}>Send a new link</a>
        </>
      ) : (
        <>
          <AuthHeading title="New password" />
          <form onSubmit={handleSubmit} className="space-y-6">
            <AuthField id="new-password" label="New password (at least 6 characters)" type="password" autoComplete="new-password" required minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} disabled={isSubmitting} />
            <AuthField id="confirm-password" label="Type it again" type="password" autoComplete="new-password" required minLength={6} value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} disabled={isSubmitting} />
            <AuthMessage error={error} />
            <AuthButton busy={isSubmitting}>{isSubmitting ? "Saving" : "Save password"}</AuthButton>
          </form>
        </>
      )}
    </AuthShell>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={null}>
      <ResetPasswordForm />
    </Suspense>
  );
}
