"use client";

import { usePathname } from "next/navigation";
import Go, { Arrival } from "@/components/ui/Go";
import SignOutButton from "@/components/SignOutButton";

/** The bar on top of every dashboard page. It stays in place while the page below changes. */
export default function WorkspaceFrame({ children }) {
  const studio = usePathname().endsWith("/edit"); // the studio uses the whole screen
  return (
    <>
      <Arrival />
      {!studio && (
        <div className="bar glass" style={{ paddingTop: "env(safe-area-inset-top)", paddingInline: "var(--safe-left) var(--safe-right)" }}>
          <div className="mx-auto flex h-14 max-w-[92em] items-center justify-between px-1 text-sm sm:px-4">
            <Go href="/admin/projects" aria-label="Orbinest, all projects" className="wordmark flex min-h-[44px] items-center text-xs">Orbinest<span>°</span></Go>
            <SignOutButton className="-mr-2" />
          </div>
        </div>
      )}
      {children}
    </>
  );
}
