"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { MapPin } from "lucide-react";
import ContactLink from "@/components/ContactLink";
import RoomViewer from "@/components/RoomViewer";
import FloorplanOverlay from "@/components/FloorplanOverlay";
import { composeFlatFloorplan, FLOORPLANS_ENABLED } from "@/lib/floorplanComposer";

/**
 * One room on its own page: the 360° view, then the materials named in it.
 * @param {{ project: Object, parentProject?: Object, siblingRooms?: Object[] }} props
 */
export default function ProjectShowcase({ project = {}, parentProject = null, siblingRooms = [] }) {
  const router = useRouter();
  const [mapOpen, setMapOpen] = useState(true);
  const hotspots = Array.isArray(project.hotspots) ? project.hotspots : [];
  const others = siblingRooms.filter((r) => r.id !== project.id && r.status === "ready");

  const plan = useMemo(() => {
    if (!FLOORPLANS_ENABLED) return null;
    if (parentProject?.floorplan_svg) return parentProject.floorplan_svg;
    if (!siblingRooms.length) return null;
    return composeFlatFloorplan({ propertyProject: parentProject || { name: project.title }, rooms: siblingRooms, activeRoomId: project.id }).svg;
  }, [parentProject, siblingRooms, project.id, project.title]);

  return (
    <main className="bg-obsidian text-base text-alabaster">
      <section className="relative h-[calc(100svh-var(--banner,0px))] w-full overflow-hidden">
        <RoomViewer panoramaUrl={project.panorama_url} previewUrl={project.thumbnail_url} hotspots={hotspots} />
        {plan && <FloorplanOverlay svgContent={plan} currentRoomId={project.id} rooms={siblingRooms.map((r) => ({ id: r.id, name: r.title }))} onRoomSelect={(id) => id !== project.id && router.push(`/projects/${id}`)} isOpen={mapOpen} onToggle={() => setMapOpen((v) => !v)} />}

        <div className="pointer-events-none absolute inset-x-0 top-0 z-30 flex items-start justify-between gap-3" style={{ padding: "var(--safe-top) var(--safe-right) 0 var(--safe-left)" }}>
          <div className="glass pointer-events-auto flex min-h-[44px] min-w-0 items-center gap-3 rounded-full px-5 text-sm">
            <Link href="/" className="wordmark text-xs" aria-label="Orbinest home">Orbinest<span>°</span></Link>
            {parentProject && <Link href={`/projects/${parentProject.id}`} className="truncate border-l border-alabaster/15 pl-3 font-medium hover:text-accent">{parentProject.name}</Link>}
          </div>
          <ContactLink subject={project.title} className="btn btn-quiet glass pointer-events-auto" />
        </div>

        <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-48 bg-gradient-to-t from-obsidian/75 to-transparent" />
        <div className="pointer-events-none absolute z-20 max-w-[min(34rem,calc(100%-7rem))] [text-shadow:0_1px_16px_#09090B]" style={{ left: "var(--safe-left)", bottom: "var(--safe-bottom)" }}>
          <h1 className="text-balance text-2xl font-medium leading-tight tracking-[-0.02em]">{project.title}</h1>
          {project.location && <p className="mt-1.5 flex items-center gap-1.5 text-sm"><MapPin className="h-4 w-4" />{project.location}</p>}
        </div>
      </section>

      {(hotspots.length > 0 || others.length > 0) && (
        <section className="mx-auto max-w-[72rem] py-[clamp(3rem,8vw,6rem)]" style={{ paddingInline: "var(--safe-left) var(--safe-right)" }}>
          {hotspots.length > 0 && (
            <>
              <h2 className="text-xl font-medium">Materials in this room</h2>
              <dl className="mt-6 grid gap-x-10 sm:grid-cols-2">
                {hotspots.map((spot) => (
                  <div key={spot.id} className="border-t border-alabaster/10 py-4">
                    <dt className="flex flex-wrap items-baseline justify-between gap-x-4 font-medium">{spot.title}{spot.tag && <span className="text-sm font-normal text-slate">{spot.tag}</span>}</dt>
                    {spot.description && <dd className="mt-1 max-w-[60ch] text-sm text-slate">{spot.description}</dd>}
                  </div>
                ))}
              </dl>
            </>
          )}
          {others.length > 0 && (
            <>
              <h2 className={`text-xl font-medium ${hotspots.length ? "mt-16" : ""}`}>Other rooms</h2>
              <ul className="mt-6 grid grid-cols-[repeat(auto-fill,minmax(min(100%,16rem),1fr))] gap-4">
                {others.map((room) => (
                  <li key={room.id}>
                    <Link href={`/projects/${room.id}`} className="group block">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={room.thumbnail_url || room.panorama_url} alt="" loading="lazy" className="aspect-[3/2] w-full rounded-xl bg-carbon object-cover" />
                      <span className="mt-2 block font-medium group-hover:text-accent">{room.title}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      )}
    </main>
  );
}
