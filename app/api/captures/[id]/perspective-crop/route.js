import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

/**
 * GET /api/captures/[id]/perspective-crop
 *
 * Generates a perspective-corrected 2D crop from an equirectangular panorama
 * using gnomonic projection. Per Section 5.8 of master_prompt_v1.md
 *
 * Query params:
 * - pitch: View pitch in degrees (-80 to 80)
 * - yaw: View yaw in degrees (-180 to 180)
 * - fov: Field of view in degrees (30-120, default 75)
 * - width: Output width in pixels (max 2000, default 800)
 * - height: Output height in pixels (max 2000, default 600)
 * - quality: JPEG quality 1-100 (default 85)
 */
export async function GET(request, { params }) {
  const { id } = await params;

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  }

  // Parse and validate query params
  const { searchParams } = new URL(request.url);

  const pitch = parseFloat(searchParams.get("pitch")) || 0;
  const yaw = parseFloat(searchParams.get("yaw")) || 0;
  const fov = parseFloat(searchParams.get("fov")) || 75;
  const width = Math.min(parseInt(searchParams.get("width")) || 800, 2000);
  const height = Math.min(parseInt(searchParams.get("height")) || 600, 2000);
  const quality = parseInt(searchParams.get("quality")) || 85;

  // Validate params
  if (pitch < -80 || pitch > 80) {
    return NextResponse.json({ error: "Pitch must be between -80 and 80 degrees." }, { status: 400 });
  }
  if (yaw < -180 || yaw > 180) {
    return NextResponse.json({ error: "Yaw must be between -180 and 180 degrees." }, { status: 400 });
  }
  if (fov < 30 || fov > 120) {
    return NextResponse.json({ error: "FOV must be between 30 and 120 degrees." }, { status: 400 });
  }

  // Fetch capture record
  const { data: capture, error: fetchError } = await supabase
    .from("captures")
    .select("id, project_id, panorama_url, user_id")
    .eq("id", id)
    .single();

  if (fetchError || !capture) {
    return NextResponse.json({ error: "Capture not found." }, { status: 404 });
  }

  // Check ownership
  if (capture.user_id !== user.id) {
    return NextResponse.json({ error: "Not authorized." }, { status: 403 });
  }

  if (!capture.panorama_url) {
    return NextResponse.json({ error: "Panorama not yet processed." }, { status: 400 });
  }

  try {
    // Fetch the panorama image
    const panoramaResponse = await fetch(capture.panorama_url);
    if (!panoramaResponse.ok) {
      throw new Error("Failed to fetch panorama");
    }

    const arrayBuffer = await panoramaResponse.arrayBuffer();
    const panoramaBuffer = Buffer.from(arrayBuffer);

    // Process the image using gnomonic projection
    const { processGnomonicProjection } = await import("@/lib/perspective-crop");
    const croppedBuffer = await processGnomonicProjection(
      panoramaBuffer,
      { pitch, yaw, fov },
      { width, height, quality }
    );

    return new NextResponse(croppedBuffer, {
      headers: {
        "Content-Type": "image/jpeg",
        "Cache-Control": "public, max-age=31536000",
      },
    });
  } catch (err) {
    console.error("Perspective crop error:", err);
    return NextResponse.json(
      { error: `Failed to generate perspective crop: ${err.message}` },
      { status: 500 }
    );
  }
}
