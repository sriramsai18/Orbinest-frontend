"use client";

import { Suspense, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { AUTH_LINK, AuthButton, AuthField, AuthHeading, AuthMessage, AuthShell } from "@/components/AuthShell";

/** Only follow ?next= to a page of this site. */
function safeNext(next) {
  if (!next) return "/admin/projects";
  try {
    const url = new URL(next, window.location.origin);
    const local = url.origin === window.location.origin && url.pathname.startsWith("/admin");
    return local ? url.pathname + url.search : "/admin/projects";
  } catch {
    return "/admin/projects";
  }
}

function LoginForm() {
  const searchParams = useSearchParams();
  const supabase = useMemo(() => createClient(), []);

  const [mode, setMode] = useState(searchParams.get("mode") === "reset" ? "reset" : "login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const [error, setError] = useState(
    searchParams.get("error") === "not_authorized"
      ? "This login isn’t linked to a company yet. Ask Orbinest to add you."
      : null
  );
  const [success, setSuccess] = useState(
    searchParams.get("reset") === "success" ? "Password saved. Sign in with your new password." : null
  );

  function switchMode(next) {
    setMode(next);
    setError(null);
    setSuccess(null);
  }

  async function handleLogin(event) {
    event.preventDefault();
    setError(null);
    setSuccess(null);
    setBusy(true);
    try {
      const { error: signInError } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (signInError) {
        setError(
          signInError.code === "invalid_credentials"
            ? "That email and password don’t match. Check both, or reset your password."
            : signInError.message
        );
        setBusy(false);
        return;
      }
      setSignedIn(true);
      const target = safeNext(searchParams.get("next"));
      const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      // Just long enough to see the room close.
      setTimeout(() => window.location.assign(target), calm ? 0 : 700);
    } catch {
      setError("Couldn’t reach Orbinest. Check your connection and try again.");
      setBusy(false);
    }
  }

  async function handleReset(event) {
    event.preventDefault();
    setError(null);
    setSuccess(null);
    setBusy(true);
    try {
      const address = email.trim().toLowerCase();
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(address, {
        redirectTo: `${window.location.origin}/auth/callback`,
      });
      if (resetError) setError(resetError.message);
      // Say the same thing for every address, so this form can't be used to
      // find out who has an account.
      else setSuccess(`If ${address} has an account, a reset link is on its way. Open it in this browser.`);
    } catch {
      setError("Couldn’t reach Orbinest. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  const emailLooksRight = /^\S+@\S+\.\S+$/.test(email.trim());
  const isReset = mode === "reset";
  const closed = signedIn ? 1 : (emailLooksRight ? 0.45 : 0) + (password.length >= 6 || (isReset && success) ? 0.4 : 0);

  return (
    <AuthShell closed={closed}>
      {isReset ? (
        <>
          <AuthHeading title="Reset password">Enter the email you sign in with. You’ll get a link to choose a new password.</AuthHeading>
          <form onSubmit={handleReset} className="space-y-6">
            <AuthField id="reset-email" label="Email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} disabled={busy} />
            <AuthMessage error={error} success={success} />
            <AuthButton busy={busy}>{busy ? "Sending link" : "Send reset link"}</AuthButton>
            <button type="button" disabled={busy} onClick={() => switchMode("login")} className={AUTH_LINK}>Back to sign in</button>
          </form>
        </>
      ) : (
        <>
          <AuthHeading title="Sign in" />
          <form onSubmit={handleLogin} className="space-y-6">
            <AuthField id="email" label="Email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} disabled={busy} />
            <AuthField id="password" label="Password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} disabled={busy} />
            <AuthMessage error={error} success={success} />
            <AuthButton busy={busy}>{busy ? "Signing in" : "Sign in"}</AuthButton>
            <button type="button" disabled={busy} onClick={() => switchMode("reset")} className={AUTH_LINK}>Forgot password?</button>
          </form>
        </>
      )}
    </AuthShell>
  );
}

export default function AdminLoginPage() {
  return (
    <Suspense fallback={null}>
      <LoginForm />
    </Suspense>
  );
}
