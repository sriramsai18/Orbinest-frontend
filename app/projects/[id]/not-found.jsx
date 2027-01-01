import Link from "next/link";

export default function ProjectNotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#0A0908] px-6 text-center text-[#F3EDE4]">
      <p className="text-xs uppercase tracking-[0.25em] text-[#B9975B]">
        Orbinest°
      </p>
      <h1 className="mt-4 text-3xl font-medium">This room isn't available</h1>
      <p className="mt-2 max-w-sm text-sm text-[#F3EDE4]/50">
        The tour you're looking for may have been moved or is no longer
        listed.
      </p>
      <Link
        href="/"
        className="mt-8 inline-flex items-center gap-2 rounded-full border border-[#B9975B]/50 px-6 py-3 text-xs uppercase tracking-[0.2em] text-[#B9975B] transition-colors hover:bg-[#B9975B]/10"
      >
        Back to Orbinest°
      </Link>
    </div>
  );
}
