"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, LogOut } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { workspace } from "@/lib/workspace";
import { cn } from "@/lib/utils";

/**
 * @param {Object} props
 * @param {string} [props.className]
 */
export default function SignOutButton({ className }) {
  const router = useRouter();
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [error, setError] = useState(null);

  async function handleSignOut() {
    setIsSigningOut(true);
    setError(null);
    const supabase = createClient();
    try {
      const { error: signOutError } = await supabase.auth.signOut();
      if (signOutError) {
        throw signOutError;
      }
      workspace.forget();
      router.push("/admin/login");
      router.refresh();
    } catch (err) {
      console.error("[SignOutButton] Failed to sign out:", err);
      setError("You are still signed in. Try again.");
      setIsSigningOut(false);
    }
  }

  return (
    <button type="button" onClick={handleSignOut} disabled={isSigningOut} className={cn("btn btn-text", className)} title={error || undefined}>
      {error ? <AlertTriangle /> : <LogOut />}
      {error ? "Try Again" : isSigningOut ? "Signing Out" : "Sign Out"}
    </button>
  );
}
