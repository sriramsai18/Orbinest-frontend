import Link from "next/link";

export default function ProjectNotFound() {
  return (
    <main className="flex min-h-[100svh] flex-col items-center justify-center bg-obsidian px-6 text-center text-alabaster">
      <p className="wordmark text-xs">Orbinest<span>°</span></p>
      <h1 className="mt-6 text-2xl font-medium tracking-[-0.02em]">This tour is not public</h1>
      <p className="mt-3 max-w-[34em] text-sm text-slate">The link may be wrong, or the studio has taken the tour down. Ask them for a new link.</p>
      <Link href="/" className="btn btn-quiet mt-8">Go to Orbinest°</Link>
    </main>
  );
}
