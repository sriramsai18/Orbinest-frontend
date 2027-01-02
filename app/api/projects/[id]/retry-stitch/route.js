import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { queueCapture } from "@/lib/stitchQueue";

/** POST /api/projects/:id/retry-stitch: stitch a room again from the photos it already has. */
export async function POST(request, { params }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in again to continue." }, { status: 401 });

  // Row rules only return rooms and captures the caller owns.
  const { data: room } = await supabase.from("projects").select("id").eq("id", id).eq("user_id", user.id).maybeSingle();
  if (!room) return NextResponse.json({ error: "This room was not found." }, { status: 404 });

  const { data: captures } = await supabase
    .from("captures").select("id, project_id, status, frame_count, photos_deleted_at")
    .eq("project_id", id).eq("user_id", user.id).order("created_at", { ascending: false }).limit(1);
  const capture = captures?.[0];
  if (!capture || capture.status === "uploading") {
    return NextResponse.json({ error: "This room has no complete set of photos. Capture it again." }, { status: 404 });
  }
  if (capture.photos_deleted_at) {
    return NextResponse.json({ error: "The photos were deleted when this room was finished. Capture it again to stitch it again." }, { status: 409 });
  }
  if (["queued", "stitching"].includes(capture.status)) return NextResponse.json({ status: capture.status }, { status: 202 });

  const problem = await queueCapture(capture, user.id);
  if (problem) {
    console.error("[retry-stitch]", problem);
    return NextResponse.json({ error: "The room could not be queued. Try again." }, { status: 500 });
  }
  return NextResponse.json({ status: "queued" }, { status: 202 });
}
