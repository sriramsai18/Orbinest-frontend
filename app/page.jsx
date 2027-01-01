import Link from "next/link";
import { ArrowRight, LayoutDashboard } from "lucide-react";

export default function HomePage() {
  return (
    <div className="relative min-h-screen flex flex-col justify-between bg-black text-white selection:bg-white/10 overflow-hidden">
      
      {/* Background gradients */}
      <div className="absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-neutral-900/50 via-black to-black" />
      <div className="absolute top-0 left-1/2 -translate-x-1/2 -z-10 h-[500px] w-[1000px] rounded-full bg-gradient-to-b from-amber-500/5 to-transparent blur-[120px]" />

      {/* Header */}
      <header className="px-6 py-8 border-b border-white/5 bg-black/40 backdrop-blur-md sticky top-0 z-50">
        <div className="mx-auto max-w-6xl flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="text-lg font-light tracking-[0.3em] uppercase text-white">
              Orbinest<span className="text-amber-500 font-normal">°</span>
            </span>
          </div>
          <Link
            href="/admin/projects"
            className="flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-4 py-1.5 text-xs font-medium uppercase tracking-wider text-white transition-all hover:bg-white hover:text-black hover:border-white"
          >
            Dashboard
            <ArrowRight className="h-3 w-3" />
          </Link>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 flex items-center justify-center px-6 py-12">
        <div className="max-w-3xl text-center space-y-8">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-amber-500/20 bg-amber-500/5 text-xs text-amber-400 font-medium tracking-wide uppercase">
            <span>Virtual Tour Engine v1.0</span>
          </div>

          <h1 className="text-4xl sm:text-6xl font-light tracking-tight leading-none text-white max-w-2xl mx-auto">
            Experience spaces from <span className="font-semibold text-transparent bg-clip-text bg-gradient-to-r from-white via-amber-200 to-white">every angle</span>
          </h1>

          <p className="text-base sm:text-lg text-white/50 max-w-xl mx-auto font-light leading-relaxed">
            Create, manage, and explore premium 360° virtual tours. Designed specifically for high-end interior showcases and real estate.
          </p>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-4 pt-4">
            <Link
              href="/admin/projects"
              className="w-full sm:w-auto flex items-center justify-center gap-2.5 rounded-lg bg-white px-6 py-3.5 text-sm font-semibold text-black transition-opacity hover:opacity-90 active:scale-[0.98]"
            >
              <LayoutDashboard className="h-4 w-4" />
              Access Admin Panel
            </Link>
          </div>

          {/* Feature Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 pt-12 border-t border-white/5">
            <div className="text-left p-5 rounded-xl border border-white/5 bg-white/[0.01] hover:border-white/10 transition-colors">
              <h3 className="text-sm font-semibold text-white">Equirectangular Support</h3>
              <p className="mt-2 text-xs text-white/40 leading-relaxed">
                Direct integration of high-resolution equirectangular files converted natively to WebP.
              </p>
            </div>
            <div className="text-left p-5 rounded-xl border border-white/5 bg-white/[0.01] hover:border-white/10 transition-colors">
              <h3 className="text-sm font-semibold text-white">Dynamic Hotspots</h3>
              <p className="mt-2 text-xs text-white/40 leading-relaxed">
                Add, edit, and position interactive hotspot badges onto spheres using Three.js raycasting.
              </p>
            </div>
            <div className="text-left p-5 rounded-xl border border-white/5 bg-white/[0.01] hover:border-white/10 transition-colors">
              <h3 className="text-sm font-semibold text-white">Supabase Enabled</h3>
              <p className="mt-2 text-xs text-white/40 leading-relaxed">
                Secure authentication, real-time metadata storage, and optimized public content delivery.
              </p>
            </div>
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="px-6 py-8 border-t border-white/5 text-center text-xs text-white/30">
        <p>© {new Date().getFullYear()} Orbinest°. Built using Next.js, Three.js, and Supabase.</p>
      </footer>
    </div>
  );
}
