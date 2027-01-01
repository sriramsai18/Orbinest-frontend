import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import ProjectShowcase from "@/components/ProjectShowcase";
import PropertyProjectShowcase from "@/components/PropertyProjectShowcase";

/**
 * Next.js 15 passes route params as a Promise.
 * @param {{ params: Promise<{ id: string }> }} props
 */
export async function generateMetadata({ params }) {
  const { id } = await params;
  const supabase = await createClient();

  // Try fetching as a property project folder first
  const { data: pp } = await supabase
    .from("property_projects")
    .select("name, property_type, location")
    .eq("id", id)
    .single();

  if (pp) {
    return {
      title: `${pp.name} (${pp.property_type}) — Orbinest°`,
      description: `Explore the dynamic 360° virtual rooms of ${pp.name} designed by Orbinest°.`,
    };
  }

  // Fallback: try fetching as an individual room
  const { data: room } = await supabase
    .from("projects")
    .select("title, location, style_category")
    .eq("id", id)
    .single();

  if (room) {
    const descriptor = [room.style_category, room.location]
      .filter(Boolean)
      .join(" · ");

    return {
      title: `${room.title} — Orbinest°`,
      description: descriptor
        ? `${descriptor}. Explore this room in an interactive 360° tour by Orbinest°.`
        : `Explore ${room.title} in an interactive 360° tour by Orbinest°.`,
    };
  }

  return { title: "Not Found — Orbinest°" };
}

export default async function ProjectPage({ params }) {
  const { id } = await params;
  const supabase = await createClient();

  // 1. Try finding a parent property project folder
  const { data: propertyProject } = await supabase
    .from("property_projects")
    .select("*")
    .eq("id", id)
    .single();

  if (propertyProject) {
    // Fetch all rooms (projects) linked to this property project
    const { data: rooms } = await supabase
      .from("projects")
      .select("*")
      .eq("property_project_id", id)
      .order("created_at", { ascending: false });

    // Transform panorama URLs for all rooms in case they are private
    // (Bucket is now public, no transformation needed)
    if (rooms && rooms.length > 0) {
      for (const r of rooms) {
        if (r.panorama_url) {
          // r.panorama_url = await getSignedUrlIfPrivate(supabase, r.panorama_url);
        }
      }
    }

    return (
      <div className="font-body">
        <PropertyProjectShowcase
          propertyProject={propertyProject}
          rooms={rooms || []}
        />
      </div>
    );
  }

  // 2. Try finding an individual room
  const { data: room } = await supabase
    .from("projects")
    .select("*")
    .eq("id", id)
    .single();

  if (room) {
    let parentProject = null;
    let siblingRooms = [];

    if (room.property_project_id) {
      const { data: pp } = await supabase
        .from("property_projects")
        .select("*")
        .eq("id", room.property_project_id)
        .single();
      parentProject = pp;

      const { data: sRooms } = await supabase
        .from("projects")
        .select("*")
        .eq("property_project_id", room.property_project_id)
        .order("created_at", { ascending: false });
      siblingRooms = sRooms || [];
    }

    return (
      <div className="font-body">
        <ProjectShowcase
          project={room}
          parentProject={parentProject}
          siblingRooms={siblingRooms}
        />
      </div>
    );
  }

  notFound();
}

