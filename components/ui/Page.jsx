import { ArrowLeft } from "lucide-react";
import Go from "@/components/ui/Go";

/** The frame of every dashboard page. */
export function Page({ narrow = false, children }) {
  return (
    <div className="min-h-[calc(100svh-3.5rem)] bg-obsidian text-sm text-alabaster" style={{ padding: "clamp(1.25rem, 2.5vw, 2.25rem) var(--safe-right) max(3rem, env(safe-area-inset-bottom)) var(--safe-left)" }}>
      <div className={`mx-auto px-1 sm:px-4 ${narrow ? "max-w-[44em]" : "max-w-[92em]"}`}>{children}</div>
    </div>
  );
}

export function BackLink({ href, children }) {
  return <Go href={href} className="btn btn-text -ml-2 mb-3"><ArrowLeft />{children}</Go>;
}

/** A short fact in a pill, for example the type of home. */
export function Tag({ on = false, children }) {
  return <span className={`whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-medium ${on ? "border-accent/60 bg-accent/10 text-accent" : "border-alabaster/15 bg-alabaster/5 text-slate"}`}>{children}</span>;
}
