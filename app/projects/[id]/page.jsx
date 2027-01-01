import { cache } from "react";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import ProjectShowcase from "@/components/ProjectShowcase";
import PropertyProjectShowcase from "@/components/PropertyProjectShowcase";

/**
 * Loads a tour by the id of a project or of a single room.
 *
 * Visitors cannot read the tables. get_public_tour() (migration 0013) returns
 * published tours only, without client names or unfinished rooms. Members of
 * the organization that owns the tour also get it unpublished, as a preview.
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
  if (!tour) return { title: "Not Found — Orbinest°" };

  const robots = tour.is_preview ? { index: false, follow: false } : undefined;
  const room = tour.rooms.find((r) => r.id === tour.room_id);

  if (room) {
    const descriptor = [room.style_category, room.location]
      .filter(Boolean)
      .join(" · ");

    return {
      title: `${room.title} — Orbinest°`,
      description: descriptor
        ? `${descriptor}. Explore this room in an interactive 360° tour by Orbinest°.`
        : `Explore ${room.title} in an interactive 360° tour by Orbinest°.`,
      robots,
    };
  }

  return {
    title: `${tour.project.name} (${tour.project.property_type}) — Orbinest°`,
    description: `Explore the dynamic 360° virtual rooms of ${tour.project.name} designed by Orbinest°.`,
    robots,
  };
}

export default async function ProjectPage({ params }) {
  const { id } = await params;
  const tour = await loadTour(id);
  if (!tour) notFound();

  const room = tour.rooms.find((r) => r.id === tour.room_id);

  return (
    <div className="font-body">
      {tour.is_preview && (
        <p className="bg-[#B9975B] px-4 py-2 text-center text-xs font-medium text-black">
          Preview. Only your team can see this until you publish it.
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
