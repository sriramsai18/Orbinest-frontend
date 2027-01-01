"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, LogOut } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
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
      router.push("/admin/login");
      router.refresh();
    } catch (err) {
      console.error("[SignOutButton] Failed to sign out:", err);
      setError(err?.message || "Could not sign out. Please try again.");
      setIsSigningOut(false);
    }
  }

  return (
    <div className="flex flex-col items-start gap-1">
      <button
        type="button"
        onClick={handleSignOut}
        disabled={isSigningOut}
        className={cn(
          "flex items-center gap-1.5 text-sm text-white/50 transition-colors hover:text-white disabled:opacity-50",
          className
        )}
      >
        <LogOut className="h-3.5 w-3.5" />
        {isSigningOut ? "Signing out…" : "Sign out"}
      </button>
      {error && (
        <span className="flex items-center gap-1 text-xs text-red-400">
          <AlertTriangle className="h-3 w-3" />
          {error}
        </span>
      )}
    </div>
  );
}
