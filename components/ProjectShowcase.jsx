"use client";

import { useMemo, useEffect, useState } from "react";
import { ArrowLeft, ArrowUpRight, ChevronDown, MapPin, Building2, Map } from "lucide-react";
import Custom360Viewer from "@/components/Custom360Viewer";
import FloorplanOverlay from "@/components/FloorplanOverlay";
import { composeFlatFloorplan, FLOORPLANS_ENABLED } from "@/lib/floorplanComposer";

const ACCENT = "#B9975B";

/**
 * @param {Object} props
 * @param {Object} props.project       Row from the `projects` table.
 * @param {Object} [props.parentProject] Parent flat/house if part of a property project
 * @param {Array}  [props.siblingRooms]  Sibling rooms in the same flat/house
 */
export default function ProjectShowcase({ project = {}, parentProject = null, siblingRooms = [] }) {
  const [scrollProgress, setScrollProgress] = useState(0);
  const [hasScrolled, setHasScrolled] = useState(false);
  const [isMiniMapOpen, setIsMiniMapOpen] = useState(true);

  useEffect(() => {
    function handleScroll() {
      const doc = document.documentElement;
      const scrollable = doc.scrollHeight - doc.clientHeight;
      const progress = scrollable > 0 ? window.scrollY / scrollable : 0;
      setScrollProgress(Math.min(1, Math.max(0, progress)));
      setHasScrolled(window.scrollY > 40);
    }
    window.addEventListener("scroll", handleScroll, { passive: true });
    handleScroll();
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  const hotspots = Array.isArray(project?.hotspots) ? project.hotspots : [];
  const createdDate = project?.created_at
    ? new Date(project.created_at).toLocaleDateString(undefined, {
        year: "numeric",
        month: "long",
      })
    : null;

  // Multi-room floorplan SVG if part of a flat, or single room floorplan
  const floorplanSvg = useMemo(() => {
    if (!FLOORPLANS_ENABLED) return null;
    if (parentProject?.floorplan_svg) return parentProject.floorplan_svg;
    if (siblingRooms.length > 0) {
      const comp = composeFlatFloorplan({
        propertyProject: parentProject || { name: project.title },
        rooms: siblingRooms,
        activeRoomId: project.id,
      });
      return comp.svg;
    }
    return null;
  }, [parentProject, siblingRooms, project.id, project.title]);

  const handleRoomSelect = (roomId) => {
    if (roomId && roomId !== project.id) {
      window.location.href = `/projects/${roomId}`;
    }
  };

  return (
    <main className="min-h-screen bg-[#0A0908] text-[#F3EDE4]">
      {/* Signature element: brass scroll-progress hairline */}
      <div
        aria-hidden="true"
        className="fixed left-0 top-0 z-[60] h-[2px] bg-[#B9975B] transition-[width] duration-150 ease-out"
        style={{ width: `${scrollProgress * 100}%` }}
      />

      {/* ---------------------------------------------------------------- */}
      {/* HERO: the 360° tour itself, full-bleed                           */}
      {/* ---------------------------------------------------------------- */}
      <section className="relative h-[100svh] w-full overflow-hidden">
        <Custom360Viewer
          panoramaUrl={project?.panorama_url}
          hotspots={hotspots}
          accentColor={ACCENT}
        />

        {/* Live Interactive Flat Floorplan Mini-Map (Google Street View style) */}
        {floorplanSvg && (
          <FloorplanOverlay
            svgContent={floorplanSvg}
            currentRoomId={project?.id}
            rooms={siblingRooms.map((r) => ({ id: r.id, name: r.title }))}
            onRoomSelect={handleRoomSelect}
            isOpen={isMiniMapOpen}
            onToggle={() => setIsMiniMapOpen(!isMiniMapOpen)}
          />
        )}

        {/* Top chrome */}
        <div className="pointer-events-none absolute inset-x-0 top-0 z-30 flex items-start justify-between p-5 sm:p-8">
          <div className="flex items-center gap-3">
            <a
              href="/"
              className="pointer-events-auto flex items-center gap-2 text-xs uppercase tracking-[0.2em] text-[#F3EDE4]/70 transition-colors hover:text-[#F3EDE4]"
              style={{ fontFamily: "var(--font-body)" }}
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Orbinest°
            </a>

            {parentProject && (
              <a
                href={`/projects/${parentProject.id}`}
                className="pointer-events-auto flex items-center gap-1.5 rounded-full border border-white/10 bg-black/40 px-3 py-1 text-xs text-[#B9975B] backdrop-blur-md transition-colors hover:bg-black/60"
              >
                <Building2 className="h-3 w-3" />
                <span>{parentProject.name}</span>
              </a>
            )}
          </div>

          <a
            href="mailto:studio@livnest-interiors.example"
            className="pointer-events-auto flex items-center gap-1.5 rounded-full border border-[#B9975B]/50 px-4 py-2 text-xs uppercase tracking-[0.15em] text-[#B9975B] transition-colors hover:bg-[#B9975B]/10"
            style={{ fontFamily: "var(--font-body)" }}
          >
            Enquire
            <ArrowUpRight className="h-3.5 w-3.5" />
          </a>
        </div>

        {/* Bottom chrome: title card */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-30 bg-gradient-to-t from-black/80 via-black/20 to-transparent px-5 pb-9 pt-24 sm:px-10 sm:pb-12">
          <div className="max-w-2xl">
            {project?.style_category && (
              <span
                className="mb-3 inline-block text-xs uppercase tracking-[0.25em] text-[#B9975B]"
                style={{ fontFamily: "var(--font-body)" }}
              >
                {project.style_category}
              </span>
            )}
            <h1
              className="text-3xl leading-[1.1] text-[#F3EDE4] sm:text-5xl"
              style={{ fontFamily: "var(--font-display)", fontWeight: 500 }}
            >
              {project?.title}
            </h1>
            {project?.location && (
              <p
                className="mt-3 flex items-center gap-1.5 text-sm text-[#F3EDE4]/60"
                style={{ fontFamily: "var(--font-body)" }}
              >
                <MapPin className="h-3.5 w-3.5" />
                {project.location}
              </p>
            )}
          </div>
        </div>

        {/* Scroll cue */}
        <div
          className={`pointer-events-none absolute inset-x-0 bottom-3 z-30 flex justify-center transition-opacity duration-500 ${
            hasScrolled ? "opacity-0" : "opacity-60"
          }`}
        >
          <ChevronDown className="h-4 w-4 animate-bounce text-[#F3EDE4]" />
        </div>
      </section>

      {/* ---------------------------------------------------------------- */}
      {/* DETAILS                                                          */}
      {/* ---------------------------------------------------------------- */}
      <section className="mx-auto max-w-5xl px-5 py-20 sm:px-10 sm:py-28">
        <div className="grid grid-cols-1 gap-12 sm:grid-cols-[1.4fr_1fr]">
          <div>
            <p
              className="text-xs uppercase tracking-[0.25em] text-[#B9975B]"
              style={{ fontFamily: "var(--font-body)" }}
            >
              About this room
            </p>
            <p
              className="mt-5 text-2xl leading-relaxed text-[#F3EDE4]/90 sm:text-3xl"
              style={{ fontFamily: "var(--font-display)", fontWeight: 400 }}
            >
              A {project?.style_category ? project.style_category.toLowerCase() : "considered"}{" "}
              interior{project?.location ? ` in ${project.location}` : ""}, captured in full
              360° so every material, sightline, and proportion can be explored before a
              single piece is delivered.
            </p>
            <p
              className="mt-6 max-w-xl text-sm leading-relaxed text-[#F3EDE4]/50"
              style={{ fontFamily: "var(--font-body)" }}
            >
              Drag anywhere inside the tour above to look around, scroll or pinch to move
              in closer, and select the marked points to see the pieces and finishes used
              throughout the space.
            </p>
          </div>

          <aside className="space-y-8 sm:border-l sm:border-[#2B2620] sm:pl-10">
            <dl className="space-y-5">
              {project?.style_category && (
                <div>
                  <dt
                    className="text-[11px] uppercase tracking-[0.2em] text-[#F3EDE4]/40"
                    style={{ fontFamily: "var(--font-body)" }}
                  >
                    Style
                  </dt>
                  <dd
                    className="mt-1 text-sm text-[#F3EDE4]/85"
                    style={{ fontFamily: "var(--font-body)" }}
                  >
                    {project.style_category}
                  </dd>
                </div>
              )}
              {project?.location && (
                <div>
                  <dt
                    className="text-[11px] uppercase tracking-[0.2em] text-[#F3EDE4]/40"
                    style={{ fontFamily: "var(--font-body)" }}
                  >
                    Location
                  </dt>
                  <dd
                    className="mt-1 text-sm text-[#F3EDE4]/85"
                    style={{ fontFamily: "var(--font-body)" }}
                  >
                    {project.location}
                  </dd>
                </div>
              )}
              {createdDate && (
                <div>
                  <dt
                    className="text-[11px] uppercase tracking-[0.2em] text-[#F3EDE4]/40"
                    style={{ fontFamily: "var(--font-body)" }}
                  >
                    Featured
                  </dt>
                  <dd
                    className="mt-1 text-sm text-[#F3EDE4]/85"
                    style={{ fontFamily: "var(--font-body)" }}
                  >
                    {createdDate}
                  </dd>
                </div>
              )}
            </dl>

            {hotspots.length > 0 && (
              <div>
                <dt
                  className="text-[11px] uppercase tracking-[0.2em] text-[#F3EDE4]/40"
                  style={{ fontFamily: "var(--font-body)" }}
                >
                  In this room
                </dt>
                <ul className="mt-3 space-y-2">
                  {hotspots.map((hotspot) => (
                    <li
                      key={hotspot.id}
                      className="flex items-baseline justify-between gap-3 border-b border-[#2B2620] pb-2 text-sm"
                      style={{ fontFamily: "var(--font-body)" }}
                    >
                      <span className="text-[#F3EDE4]/80">{hotspot.title}</span>
                      {hotspot.tag && (
                        <span className="shrink-0 text-xs text-[#B9975B]">{hotspot.tag}</span>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </aside>
        </div>
      </section>

      {/* ---------------------------------------------------------------- */}
      {/* CLOSING CTA                                                      */}
      {/* ---------------------------------------------------------------- */}
      <section className="border-t border-[#2B2620] px-5 py-16 text-center sm:px-10 sm:py-24">
        <p
          className="text-2xl text-[#F3EDE4] sm:text-3xl"
          style={{ fontFamily: "var(--font-display)", fontWeight: 500 }}
        >
          Interested in a room like this?
        </p>
        <a
          href="mailto:studio@livnest-interiors.example"
          className="mt-6 inline-flex items-center gap-2 rounded-full border border-[#B9975B]/50 px-6 py-3 text-xs uppercase tracking-[0.2em] text-[#B9975B] transition-colors hover:bg-[#B9975B]/10"
          style={{ fontFamily: "var(--font-body)" }}
        >
          Start a conversation
          <ArrowUpRight className="h-3.5 w-3.5" />
        </a>
      </section>
    </main>
  );
}
