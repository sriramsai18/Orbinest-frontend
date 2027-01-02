"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, MapPin, Ruler } from "lucide-react";
import ContactLink from "@/components/ContactLink";
import RoomViewer from "@/components/RoomViewer";
import FloorplanOverlay from "@/components/FloorplanOverlay";
import { composeFlatFloorplan, FLOORPLANS_ENABLED } from "@/lib/floorplanComposer";

const TYPE_LABELS = { Studio: "Studio flat", "1BHK": "1 BHK flat", "2BHK": "2 BHK flat", "3BHK": "3 BHK flat", "4BHK": "4 BHK flat", Commercial: "Commercial space" };

/**
 * The public page of a project: its rooms, and a full-screen walk through them.
 * @param {{ propertyProject: Object, rooms: Object[] }} props
 */
export default function PropertyProjectShowcase({ propertyProject = {}, rooms = [] }) {
  const ready = useMemo(() => rooms.filter((r) => r.status === "ready"), [rooms]);
  const waiting = rooms.length - ready.length;
  const [openId, setOpenId] = useState(null);
  const [mapOpen, setMapOpen] = useState(true);
  const open = ready.find((r) => r.id === openId);

  const plan = useMemo(() => {
    if (!FLOORPLANS_ENABLED || !ready.length) return null;
    return propertyProject.floorplan_svg || composeFlatFloorplan({ propertyProject, rooms: ready, activeRoomId: openId }).svg;
  }, [propertyProject, ready, openId]);

  // While a room is open the page behind it stays still, and Escape closes the room.
  useEffect(() => {
    if (!openId) return undefined;
    const onKey = (event) => event.key === "Escape" && setOpenId(null);
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => { document.body.style.overflow = ""; window.removeEventListener("keydown", onKey); };
  }, [openId]);

  const facts = [TYPE_LABELS[propertyProject.property_type] || propertyProject.property_type, `${ready.length} ${ready.length === 1 ? "room" : "rooms"}`].filter(Boolean);

  return (
    <main className="min-h-[100svh] bg-obsidian text-base text-alabaster" style={{ paddingInline: "var(--safe-left) var(--safe-right)" }}>
      <div className="mx-auto max-w-[72rem]">
        <header className="flex items-center justify-between py-4" style={{ paddingTop: "max(1rem, env(safe-area-inset-top))" }}>
          <Link href="/" className="wordmark text-sm" aria-label="Orbinest home">Orbinest<span>°</span></Link>
          <ContactLink subject={propertyProject.name} />
        </header>

        <section className="py-[clamp(3rem,9vw,7rem)]">
          <h1 className="max-w-[18ch] text-balance text-3xl font-medium leading-[1.05] tracking-[-0.03em]">{propertyProject.name}</h1>
          <p className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-2 text-slate">
            <span>{facts.join(", ")}</span>
            {propertyProject.location && <span className="flex items-center gap-1.5"><MapPin className="h-4 w-4" />{propertyProject.location}</span>}
            {propertyProject.total_area_sqft && <span className="flex items-center gap-1.5"><Ruler className="h-4 w-4" />{Number(propertyProject.total_area_sqft).toLocaleString()} sq ft</span>}
          </p>
          {ready.length > 0 && <button type="button" onClick={() => setOpenId(ready[0].id)} className="btn btn-primary mt-8 min-h-[48px]">Open 3D Tour</button>}
        </section>

        {plan && (
          <section className="pb-16">
            <h2 className="mb-4 text-xl font-medium">Floor plan</h2>
            <div
              className="flex aspect-[16/10] items-center justify-center overflow-hidden rounded-2xl border border-alabaster/10 p-2 sm:aspect-[21/10] [&_svg]:max-h-full [&_svg]:max-w-full"
              dangerouslySetInnerHTML={{ __html: plan }}
              onClick={(e) => { const id = e.target.closest("[data-room-id]")?.getAttribute("data-room-id"); if (id) setOpenId(id); }}
            />
          </section>
        )}

        <section className="pb-24">
          <h2 className="mb-5 text-xl font-medium">Rooms</h2>
          {ready.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-alabaster/20 px-6 py-16 text-center text-slate">No room is finished yet. Open this link again later.</p>
          ) : (
            <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,19rem),1fr))] gap-4 sm:gap-6">
              {ready.map((room) => {
                const spots = Array.isArray(room.hotspots) ? room.hotspots.length : 0;
                return (
                  <li key={room.id}>
                    <button type="button" onClick={() => setOpenId(room.id)} className="group block w-full text-left">
                      <span className="block aspect-[3/2] overflow-hidden rounded-xl bg-carbon">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={room.thumbnail_url || room.panorama_url} alt="" loading="lazy" className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]" />
                      </span>
                      <span className="mt-3 block text-lg font-medium leading-snug group-hover:text-accent">{room.title}</span>
                      {spots > 0 && <span className="text-sm text-slate">{spots} {spots === 1 ? "material" : "materials"} named</span>}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          {waiting > 0 && ready.length > 0 && <p className="mt-8 text-sm text-slate">{waiting === 1 ? "One more room is" : `${waiting} more rooms are`} being prepared.</p>}
        </section>
      </div>

      {open && (
        <div className="fixed inset-0 z-50 bg-obsidian" role="dialog" aria-modal="true" aria-label={open.title}>
          <RoomViewer key={open.id} panoramaUrl={open.panorama_url} previewUrl={open.thumbnail_url} hotspots={Array.isArray(open.hotspots) ? open.hotspots : []} onHotspotSelect={(spot) => spot.target_room_id && setOpenId(spot.target_room_id)} />
          <div className="glass absolute z-40 flex items-center gap-1 rounded-full pr-5 text-sm" style={{ left: "var(--safe-left)", top: "var(--safe-top)", maxWidth: "calc(100% - var(--safe-left) - var(--safe-right))" }}>
            <button type="button" autoFocus onClick={() => setOpenId(null)} aria-label="Close the tour" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full hover:text-accent"><ArrowLeft className="h-4 w-4" /></button>
            <h2 className="truncate font-semibold">{open.title}</h2>
          </div>
          {ready.length > 1 && (
            <nav aria-label="Rooms" className="glass absolute left-1/2 z-30 flex -translate-x-1/2 gap-1 overflow-x-auto rounded-full p-1 text-sm [scrollbar-width:none]" style={{ bottom: "var(--safe-bottom)", maxWidth: "calc(100% - 2 * var(--safe-right) - 7.5rem)" }}>
              {ready.map((r) => (
                <button key={r.id} type="button" onClick={() => setOpenId(r.id)} aria-current={r.id === open.id || undefined} className={`min-h-[40px] shrink-0 whitespace-nowrap rounded-full px-4 ${r.id === open.id ? "bg-accent font-semibold text-obsidian" : "text-slate hover:text-alabaster"}`}>{r.title}</button>
              ))}
            </nav>
          )}
          {plan && <FloorplanOverlay svgContent={plan} currentRoomId={open.id} rooms={ready.map((r) => ({ id: r.id, name: r.title }))} onRoomSelect={setOpenId} isOpen={mapOpen} onToggle={() => setMapOpen((v) => !v)} />}
        </div>
      )}
    </main>
  );
}
