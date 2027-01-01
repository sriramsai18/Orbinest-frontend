"use client";

import { useMemo, useState } from "react";
import {
  ArrowLeft,
  ArrowUpRight,
  Building2,
  ChevronRight,
  Compass,
  Eye,
  Map,
  MapPin,
  Maximize2,
  Ruler,
  User,
  X,
} from "lucide-react";
import Custom360Viewer from "@/components/Custom360Viewer";
import FloorplanOverlay from "@/components/FloorplanOverlay";
import { composeFlatFloorplan, FLOORPLANS_ENABLED } from "@/lib/floorplanComposer";

const ACCENT = "#B9975B";

const TYPE_LABELS = {
  Studio: "Studio Apartment",
  "1BHK": "1 BHK Residence",
  "2BHK": "2 BHK Residence",
  "3BHK": "3 BHK Residence",
  "4BHK": "4 BHK Residence",
  Villa: "Luxury Villa",
  Penthouse: "Premium Penthouse",
  Duplex: "Luxury Duplex",
  Office: "Bespoke Office Suite",
  Commercial: "Commercial Space",
};

/**
 * PropertyProjectShowcase — premium public facing overview of a property project
 * and its dynamic rooms with Google Street View-style multi-room walkthrough.
 *
 * @param {Object} props
 * @param {Object} props.propertyProject - Parent project details
 * @param {Array}  props.rooms           - List of rooms in this project
 */
export default function PropertyProjectShowcase({ propertyProject = {}, rooms = [] }) {
  const readyRooms = useMemo(() => rooms.filter((r) => r.status === "ready"), [rooms]);
  const otherRooms = useMemo(() => rooms.filter((r) => r.status !== "ready"), [rooms]);

  // Active Street View Walkthrough State
  const [activeRoomId, setActiveRoomId] = useState(null);
  const [isWalkthroughOpen, setIsWalkthroughOpen] = useState(false);
  const [isMiniMapOpen, setIsMiniMapOpen] = useState(true);

  // Active room object
  const activeRoom = useMemo(() => {
    if (!activeRoomId && readyRooms.length > 0) return readyRooms[0];
    return readyRooms.find((r) => r.id === activeRoomId) || readyRooms[0];
  }, [activeRoomId, readyRooms]);

  // Whole-Flat Architectural Floorplan SVG
  const floorplanSvg = useMemo(() => {
    if (!FLOORPLANS_ENABLED) return null;
    if (propertyProject.floorplan_svg) return propertyProject.floorplan_svg;
    if (readyRooms.length === 0) return null;
    const comp = composeFlatFloorplan({
      propertyProject,
      rooms: readyRooms,
      activeRoomId: activeRoom?.id,
    });
    return comp.svg;
  }, [propertyProject, readyRooms, activeRoom?.id]);

  const handleStartWalkthrough = (roomId) => {
    setActiveRoomId(roomId || readyRooms[0]?.id);
    setIsWalkthroughOpen(true);
  };

  const handleRoomSelect = (roomId) => {
    setActiveRoomId(roomId);
  };

  return (
    <main className="relative min-h-screen overflow-x-clip bg-[#0A0908] text-[#F3EDE4] selection:bg-white/10 selection:text-black">
      {/* Background radial glow */}
      <div className="absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-neutral-900/40 via-black to-black" />
      <div className="absolute top-0 left-1/2 -translate-x-1/2 -z-10 h-[600px] w-[1200px] rounded-full bg-gradient-to-b from-[#B9975B]/5 to-transparent blur-[140px]" />

      {/* Navigation */}
      <header className="px-6 py-8 border-b border-white/5 bg-black/20 backdrop-blur-md sticky top-0 z-50">
        <div className="mx-auto max-w-6xl flex items-center justify-between">
          <a
            href="/"
            className="flex items-center gap-2 text-xs uppercase tracking-[0.2em] text-[#F3EDE4]/70 transition-colors hover:text-[#F3EDE4]"
            style={{ fontFamily: "var(--font-body)" }}
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Orbinest°
          </a>
          <a
            href="mailto:studio@livnest-interiors.example"
            className="flex items-center gap-1.5 rounded-full border border-[#B9975B]/50 px-4 py-1.5 text-xs uppercase tracking-[0.15em] text-[#B9975B] transition-colors hover:bg-[#B9975B]/10"
            style={{ fontFamily: "var(--font-body)" }}
          >
            Enquire
            <ArrowUpRight className="h-3.5 w-3.5" />
          </a>
        </div>
      </header>

      {/* Hero section */}
      <section className="mx-auto max-w-6xl px-6 pt-16 pb-12 sm:pt-24 md:pb-16">
        <div className="max-w-3xl space-y-6">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-[#B9975B]/20 bg-[#B9975B]/5 text-xs text-[#B9975B] font-medium tracking-wider uppercase">
            <span>{TYPE_LABELS[propertyProject?.property_type] || "Private Residence"}</span>
          </div>

          <h1
            className="text-4xl sm:text-6xl font-light tracking-tight leading-none text-white"
            style={{ fontFamily: "var(--font-display)" }}
          >
            {propertyProject?.name}
          </h1>

          <p
            className="text-base sm:text-lg text-white/50 max-w-xl font-light leading-relaxed"
            style={{ fontFamily: "var(--font-body)" }}
          >
            Explore the bespoke interiors and architectural sightlines of this premium property project.
            Drag and look around inside each completed room below.
          </p>

          {/* Action CTAs */}
          <div className="pt-4 flex flex-wrap items-center gap-4">
            {readyRooms.length > 0 && (
              <button
                type="button"
                onClick={() => handleStartWalkthrough(readyRooms[0]?.id)}
                className="inline-flex items-center gap-2 rounded-full bg-[#B9975B] px-6 py-3.5 text-xs font-semibold uppercase tracking-wider text-black transition-all hover:bg-white hover:scale-[1.02] shadow-lg shadow-[#B9975B]/20 active:scale-[0.98]"
              >
                <Eye className="h-4 w-4" />
                Start Full Flat 360° Tour
              </button>
            )}

            {floorplanSvg && (
              <a
                href="#floorplan-section"
                className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/5 px-6 py-3.5 text-xs font-medium uppercase tracking-wider text-white transition-colors hover:bg-white/10"
              >
                <Map className="h-4 w-4 text-[#B9975B]" />
                View Flat Floorplan
              </a>
            )}
          </div>

          {/* Project Meta Details */}
          <div className="pt-6 border-t border-white/5 flex flex-wrap items-center gap-x-8 gap-y-3 text-sm text-[#F3EDE4]/60">
            {propertyProject?.client_name && (
              <span className="flex items-center gap-2">
                <User className="h-4 w-4 text-[#B9975B]/85" />
                <span className="text-[#F3EDE4]/40 font-light">Client:</span> {propertyProject.client_name}
              </span>
            )}
            {propertyProject?.location && (
              <span className="flex items-center gap-2">
                <MapPin className="h-4 w-4 text-[#B9975B]/85" />
                <span className="text-[#F3EDE4]/40 font-light">Location:</span> {propertyProject.location}
              </span>
            )}
            {propertyProject?.total_area_sqft && (
              <span className="flex items-center gap-2">
                <Ruler className="h-4 w-4 text-[#B9975B]/85" />
                <span className="text-[#F3EDE4]/40 font-light">Total Area:</span> {Number(propertyProject.total_area_sqft).toLocaleString()} sq ft
              </span>
            )}
          </div>
        </div>
      </section>

      {/* ── WHOLE-FLAT ARCHITECTURAL FLOORPLAN SECTION ───────────── */}
      {floorplanSvg && (
        <section id="floorplan-section" className="mx-auto max-w-6xl px-6 pb-16">
          <div className="rounded-3xl border border-white/10 bg-white/[0.015] p-6 sm:p-8 backdrop-blur-sm">
            <div className="mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-white/5 pb-4">
              <div>
                <span className="text-[10px] uppercase tracking-[0.2em] text-[#B9975B]">
                  Architectural Blueprint
                </span>
                <h2
                  className="mt-1 text-2xl font-light text-white flex items-center gap-3"
                  style={{ fontFamily: "var(--font-display)" }}
                >
                  Whole-Flat Interactive Floorplan
                </h2>
                <p className="mt-1 text-xs text-white/50">
                  Click any room on the floorplan to teleport into its 360° Street View tour.
                </p>
              </div>

              {readyRooms.length > 0 && (
                <button
                  type="button"
                  onClick={() => handleStartWalkthrough(readyRooms[0]?.id)}
                  className="inline-flex items-center gap-2 rounded-full border border-[#B9975B]/50 bg-[#B9975B]/10 px-5 py-2.5 text-xs font-semibold uppercase tracking-wider text-[#B9975B] transition-colors hover:bg-[#B9975B]/20"
                >
                  <Eye className="h-3.5 w-3.5" />
                  Explore 360° Walkthrough
                </button>
              )}
            </div>

            {/* Architectural SVG Display */}
            <div className="relative aspect-[16/10] sm:aspect-[21/10] w-full overflow-hidden rounded-2xl border border-white/10 bg-black/60 shadow-2xl flex items-center justify-center p-2">
              <div
                className="h-full w-full flex items-center justify-center [&_svg]:max-h-full [&_svg]:max-w-full [&_svg]:object-contain select-none"
                dangerouslySetInnerHTML={{ __html: floorplanSvg }}
                onClick={(e) => {
                  const node = e.target.closest("[data-room-id]");
                  if (node) {
                    const roomId = node.getAttribute("data-room-id");
                    if (roomId) handleStartWalkthrough(roomId);
                  }
                }}
              />
            </div>
          </div>
        </section>
      )}

      {/* Rooms Showcase */}
      <section className="mx-auto max-w-6xl px-6 pb-24">
        {/* Section Title */}
        <div className="mb-8 border-b border-white/5 pb-4 flex items-center justify-between">
          <h2
            className="text-lg font-light tracking-wider text-[#F3EDE4]/70 uppercase"
            style={{ fontFamily: "var(--font-body)" }}
          >
            Individual Room Nodes ({readyRooms.length})
          </h2>
        </div>

        {readyRooms.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-white/10 p-12 text-center text-white/30">
            <Building2 className="mx-auto h-8 w-8 text-[#B9975B]/40" />
            <p className="mt-4 text-sm font-light">
              No room tours are ready to display yet. Check back soon.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-3">
            {readyRooms.map((room) => {
              const hotspotCount = Array.isArray(room.hotspots) ? room.hotspots.length : 0;
              const dims = room.floorplan_dimensions || room.metadata?.floorplan_dimensions;
              const dimsStr = dims?.width && dims?.length ? `${dims.width}' × ${dims.length}' (~${dims.area_sqft || Math.round(dims.width * dims.length)} sq ft)` : null;

              return (
                <div
                  key={room.id}
                  onClick={() => handleStartWalkthrough(room.id)}
                  className="group relative flex flex-col overflow-hidden rounded-2xl border border-white/5 bg-white/[0.01] transition-all duration-500 hover:border-[#B9975B]/30 hover:bg-[#B9975B]/[0.02] hover:-translate-y-1 cursor-pointer"
                >
                  {/* Photo sphere thumbnail */}
                  <div className="relative aspect-[3/2] overflow-hidden bg-neutral-900">
                    <img
                      src={room.thumbnail_url || room.panorama_url}
                      alt={room.title}
                      className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-105"
                      loading="lazy"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/65 via-transparent to-transparent opacity-60 transition-opacity duration-500 group-hover:opacity-85" />
                    
                    {/* Enter Tour Overlay */}
                    <div className="absolute inset-0 flex items-center justify-center opacity-0 transition-opacity duration-500 group-hover:opacity-100 bg-black/30 backdrop-blur-[2px]">
                      <span className="rounded-full border border-[#B9975B] bg-[#B9975B] px-5 py-2 text-xs font-semibold uppercase tracking-wider text-black transition-all hover:bg-transparent hover:text-[#B9975B]">
                        Enter 360° Tour
                      </span>
                    </div>
                  </div>

                  {/* Room details */}
                  <div className="p-5 flex-1 flex flex-col justify-between">
                    <div>
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] uppercase tracking-[0.2em] text-[#B9975B]">
                          {room.style_category || "Bespoke Design"}
                        </span>
                        {dimsStr && (
                          <span className="text-[10px] text-white/40">{dimsStr}</span>
                        )}
                      </div>
                      <h3
                        className="mt-1 text-lg font-light text-white group-hover:text-[#B9975B] transition-colors"
                        style={{ fontFamily: "var(--font-display)" }}
                      >
                        {room.title}
                      </h3>
                    </div>

                    <div className="mt-6 pt-4 border-t border-white/5 flex items-center justify-between text-xs text-white/30">
                      <span>{hotspotCount} Interactive Hotspot{hotspotCount !== 1 ? "s" : ""}</span>
                      <span className="flex items-center gap-1 text-[#B9975B]/80 font-medium group-hover:translate-x-0.5 transition-transform">
                        Explore <ArrowUpRight className="h-3.5 w-3.5" />
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Processing/In progress rooms */}
        {otherRooms.length > 0 && (
          <div className="mt-16">
            <div className="mb-6 border-b border-white/5 pb-4">
              <h3
                className="text-xs uppercase tracking-[0.2em] text-white/40"
                style={{ fontFamily: "var(--font-body)" }}
              >
                Upcoming Spaces ({otherRooms.length})
              </h3>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {otherRooms.map((room) => (
                <div
                  key={room.id}
                  className="flex items-center justify-between rounded-xl border border-white/5 bg-white/[0.01] px-5 py-4 text-sm"
                >
                  <div className="truncate pr-4">
                    <p className="truncate font-light text-white/70">{room.title}</p>
                    <p className="text-[10px] text-white/30 uppercase tracking-wider mt-0.5">{room.style_category}</p>
                  </div>
                  <span className="shrink-0 rounded-full bg-white/5 px-2.5 py-1 text-xs text-white/40">
                    Stitching in progress…
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* ── FULLSCREEN GOOGLE STREET VIEW 360 WALKTHROUGH MODAL ───── */}
      {isWalkthroughOpen && activeRoom && (
        <div className="fixed inset-0 z-50 flex flex-col bg-black">
          {/* Top Tour Chrome */}
          <header className="pointer-events-auto absolute inset-x-0 top-0 z-40 flex items-center justify-between bg-gradient-to-b from-black/80 via-black/40 to-transparent p-5 sm:p-6">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setIsWalkthroughOpen(false)}
                className="flex items-center gap-1.5 rounded-full border border-white/20 bg-black/60 px-3.5 py-1.5 text-xs text-white/80 backdrop-blur-md transition-colors hover:bg-black/90 hover:text-white"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Exit Walkthrough
              </button>

              <div className="hidden sm:block">
                <span className="text-[10px] uppercase tracking-[0.2em] text-[#B9975B]">
                  {propertyProject?.name || "Property Tour"}
                </span>
                <h2 className="text-sm font-medium text-white">{activeRoom.title}</h2>
              </div>
            </div>

            {/* Room Switcher Pills */}
            <div className="flex items-center gap-1.5 overflow-x-auto rounded-full border border-white/10 bg-black/60 p-1 backdrop-blur-md max-w-[50vw]">
              {readyRooms.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => handleRoomSelect(r.id)}
                  className={`rounded-full px-3 py-1 text-xs transition-colors whitespace-nowrap ${
                    r.id === activeRoom.id
                      ? "bg-[#B9975B] text-black font-semibold shadow"
                      : "text-white/70 hover:bg-white/10 hover:text-white"
                  }`}
                >
                  {r.title}
                </button>
              ))}
            </div>
          </header>

          {/* 360 Panorama Viewer */}
          <div className="relative flex-1 h-full w-full">
            <Custom360Viewer
              key={activeRoom.id}
              panoramaUrl={activeRoom.panorama_url}
              hotspots={Array.isArray(activeRoom.hotspots) ? activeRoom.hotspots : []}
              accentColor={ACCENT}
              onHotspotSelect={(hotspot) => {
                // If hotspot has a target room, switch to it
                if (hotspot.target_room_id) {
                  handleRoomSelect(hotspot.target_room_id);
                }
              }}
            />

            {/* Live Interactive Flat Floorplan Mini-Map (Google Street View style) */}
            {floorplanSvg && (
              <FloorplanOverlay
                svgContent={floorplanSvg}
                currentRoomId={activeRoom.id}
                rooms={readyRooms.map((r) => ({ id: r.id, name: r.title }))}
                onRoomSelect={handleRoomSelect}
                isOpen={isMiniMapOpen}
                onToggle={() => setIsMiniMapOpen(!isMiniMapOpen)}
              />
            )}
          </div>
        </div>
      )}

      {/* Premium Footer CTA */}
      <footer className="border-t border-[#2B2620] px-6 py-20 text-center">
        <p
          className="text-2xl text-[#F3EDE4] sm:text-3xl"
          style={{ fontFamily: "var(--font-display)", fontWeight: 500 }}
        >
          Want to see more of our craft?
        </p>
        <a
          href="mailto:studio@livnest-interiors.example"
          className="mt-6 inline-flex items-center gap-2 rounded-full border border-[#B9975B]/50 px-6 py-3 text-xs uppercase tracking-[0.2em] text-[#B9975B] transition-colors hover:bg-[#B9975B]/10"
          style={{ fontFamily: "var(--font-body)" }}
        >
          Contact our Studio
          <ArrowUpRight className="h-3.5 w-3.5" />
        </a>
        <p className="mt-12 text-[10px] text-white/20 uppercase tracking-[0.15em]">
          © {new Date().getFullYear()} Orbinest°. All rights reserved.
        </p>
      </footer>
    </main>
  );
}