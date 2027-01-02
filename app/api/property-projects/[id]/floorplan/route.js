import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { composeFlatFloorplan, FLOORPLANS_ENABLED } from "@/lib/floorplanComposer";

/**
 * GET /api/property-projects/[id]/floorplan
 * Fetch or automatically compose the architectural floorplan for a property project.
 */
export async function GET(request, { params }) {
  if (!FLOORPLANS_ENABLED) {
    return NextResponse.json({ error: "Floorplans are switched off." }, { status: 404 });
  }

  const { id: propertyProjectId } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in again to continue." }, { status: 401 });

  // 1. Fetch property project
  const { data: pp, error: ppError } = await supabase
    .from("property_projects")
    .select("*")
    .eq("id", propertyProjectId).eq("user_id", user.id)
    .single();

  if (ppError || !pp) {
    return NextResponse.json({ error: "Property project not found" }, { status: 404 });
  }

  // 2. Fetch all rooms
  const { data: rooms, error: roomsError } = await supabase
    .from("projects")
    .select("*")
    .eq("property_project_id", propertyProjectId).eq("user_id", user.id)
    .order("created_at", { ascending: true });

  if (roomsError) {
    return NextResponse.json({ error: roomsError.message }, { status: 500 });
  }

  const readyRooms = (rooms || []).filter((r) => r.status === "ready");

  // If floorplan_svg is already present, return it
  if (pp.floorplan_svg && readyRooms.length > 0) {
    return NextResponse.json({
      floorplan_svg: pp.floorplan_svg,
      total_area_sqft: pp.total_area_sqft,
      rooms: readyRooms,
    });
  }

  // Otherwise generate on the fly
  const result = composeFlatFloorplan({
    propertyProject: pp,
    rooms: readyRooms,
  });

  return NextResponse.json({
    floorplan_svg: result.svg,
    total_area_sqft: result.totalArea,
    room_count: result.roomCount,
    bounds: result.bounds,
    rooms: readyRooms,
  });
}

/**
 * POST /api/property-projects/[id]/floorplan
 * Generate / regenerate and persist the whole-flat floorplan.
 */
export async function POST(request, { params }) {
  if (!FLOORPLANS_ENABLED) {
    return NextResponse.json({ error: "Floorplans are switched off." }, { status: 404 });
  }

  const { id: propertyProjectId } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in again to continue." }, { status: 401 });

  // 1. Fetch property project
  const { data: pp, error: ppError } = await supabase
    .from("property_projects")
    .select("*")
    .eq("id", propertyProjectId).eq("user_id", user.id)
    .single();

  if (ppError || !pp) {
    return NextResponse.json({ error: "Property project not found" }, { status: 404 });
  }

  // 2. Fetch all rooms
  const { data: rooms, error: roomsError } = await supabase
    .from("projects")
    .select("*")
    .eq("property_project_id", propertyProjectId).eq("user_id", user.id)
    .order("created_at", { ascending: true });

  if (roomsError) {
    return NextResponse.json({ error: roomsError.message }, { status: 500 });
  }

  const readyRooms = (rooms || []).filter((r) => r.status === "ready");

  if (readyRooms.length === 0) {
    return NextResponse.json(
      { error: "No ready rooms found to generate a floorplan. Please capture at least one room first." },
      { status: 400 }
    );
  }

  // 3. Compose Multi-Room Architectural Floorplan
  const result = composeFlatFloorplan({
    propertyProject: pp,
    rooms: readyRooms,
  });

  // 4. Update property_projects table (gracefully handles if migration 0010 hasn't run yet)
  const updatePayload = {
    total_area_sqft: result.totalArea,
  };

  // Try updating with floorplan_svg
  const { error: updateError } = await supabase
    .from("property_projects")
    .update({
      ...updatePayload,
      floorplan_svg: result.svg,
      floorplan_data: {
        bounds: result.bounds,
        room_count: result.roomCount,
        generated_at: new Date().toISOString(),
      },
    })
    .eq("id", propertyProjectId).eq("user_id", user.id);

  if (updateError) {
    // If column doesn't exist yet in Supabase schema, fall back to updating total_area_sqft
    console.warn("Could not save floorplan_svg column (migration pending), returning generated SVG in memory:", updateError.message);
    await supabase.from("property_projects").update(updatePayload).eq("id", propertyProjectId).eq("user_id", user.id);
  }

  return NextResponse.json({
    success: true,
    floorplan_svg: result.svg,
    total_area_sqft: result.totalArea,
    room_count: result.roomCount,
    bounds: result.bounds,
  });
}
