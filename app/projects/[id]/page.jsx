import { cache } from "react";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import ProjectShowcase from "@/components/ProjectShowcase";
import PropertyProjectShowcase from "@/components/PropertyProjectShowcase";

/**
 * Loads a tour by the id of a project or of a single room.
 *
 * Visitors cannot read the tables. get_public_tour() (migration 0016) returns
 * published tours only, without client names or unfinished rooms. The owner
 * also gets an unpublished tour, as a preview.
 */
const loadTour = cache(async (id) => {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_public_tour", { tour_id: id });
  if (error) {
    if (error.code === "22P02") return null; // not a valid id
    throw new Error(`Could not load the tour: ${error.message}`);
  }
  return data;
});

/**
 * Next.js 15 passes route params as a Promise.
 * @param {{ params: Promise<{ id: string }> }} props
 */
export async function generateMetadata({ params }) {
  const { id } = await params;
  const tour = await loadTour(id);
  if (!tour) return { title: "Tour not found | Orbinest°" };

  const robots = tour.is_preview ? { index: false, follow: false } : undefined;
  const room = tour.rooms.find((r) => r.id === tour.room_id);
  const place = (name, location) => `Look around ${name}${location ? ` in ${location}` : ""} in 360°.`;
  const about = room || tour.project, name = room ? room.title : tour.project.name;
  const title = `${name} | Orbinest°`, description = place(name, about.location);
  const images = [{ url: "/og-image.png", width: 1200, height: 630, alt: "Orbinest°" }];
  return { title, description, robots, openGraph: { type: "website", siteName: "Orbinest°", title, description, images }, twitter: { card: "summary_large_image", title, description, images } };
}

export default async function ProjectPage({ params }) {
  const { id } = await params;
  const tour = await loadTour(id);
  if (!tour) notFound();

  const room = tour.rooms.find((r) => r.id === tour.room_id);

  return (
    <div style={tour.is_preview ? { "--banner": "2.25rem" } : undefined}>
      {tour.is_preview && (
        <p className="flex h-9 items-center justify-center bg-accent px-4 text-xs font-semibold text-obsidian">
          Preview. Only you can see this page.
        </p>
      )}
      {room ? (
        <ProjectShowcase
          project={room}
          parentProject={tour.project}
          siblingRooms={tour.project ? tour.rooms : []}
        />
      ) : (
        <PropertyProjectShowcase propertyProject={tour.project} rooms={tour.rooms} />
      )}
    </div>
  );
}
