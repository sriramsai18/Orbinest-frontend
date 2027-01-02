import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/**
 * POST /api/captures/upload
 *
 * Server-side upload endpoint that validates authentication and
 * uploads frames to Supabase Storage using the service-role client
 * (bypassing storage RLS) after confirming that the room belongs to the
 * caller and that the capture is not someone else's.
 *
 * Body: FormData with:
 *   - projectId: string (the room)
 *   - captureId: string
 *   - frame: File (the image blob)
 *   - index: number (frame index)
 *   - metadata: JSON string with { pitch, yaw, targetId, ev, isHdr, hdrTier }
 */
export async function POST(request) {
  // Check authentication server-side using the user's session
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "You are signed out. Sign in and try again." }, { status: 401 });
  }

  try {
    const formData = await request.formData();
    const projectId = String(formData.get("projectId") || "");
    const captureId = String(formData.get("captureId") || "");
    const frame = formData.get("frame");
    const index = parseInt(formData.get("index"), 10);
    const metadataStr = formData.get("metadata");

    if (!UUID.test(projectId) || !UUID.test(captureId) || !frame || !(index >= 0 && index < 1000)) {
      return NextResponse.json(
        { error: "The photo was not sent completely. Try again." },
        { status: 400 }
      );
    }

    const metadata = metadataStr ? JSON.parse(metadataStr) : {};
    const path = `${captureId.toLowerCase()}/${String(index).padStart(3, "0")}.jpg`;

    // Row rules only return rooms the caller owns.
    const { data: room, error: roomError } = await supabase
      .from("projects")
      .select("id")
      .eq("id", projectId)
      .eq("user_id", user.id)
      .maybeSingle();
    if (roomError) {
      return NextResponse.json({ error: "Orbinest could not be reached. Try again." }, { status: 503 });
    }
    if (!room) {
      return NextResponse.json({ error: "This room belongs to another account." }, { status: 403 });
    }

    // The capture row is written after the photos, so normally there is none
    // yet. If there is one, it must be for this room. Checked with the
    // service role because other people's captures are hidden from us.
    const adminClient = createAdminClient();
    const { data: existing, error: existingError } = await adminClient
      .from("captures")
      .select("project_id, user_id")
      .eq("id", captureId)
      .maybeSingle();
    if (existingError) {
      return NextResponse.json({ error: "Orbinest could not be reached. Try again." }, { status: 503 });
    }
    if (existing && (existing.project_id !== room.id || existing.user_id !== user.id)) {
      return NextResponse.json({ error: "This room belongs to another account." }, { status: 403 });
    }

    // Convert Web File to Buffer to guarantee binary data is transmitted.
    // Some Node.js environments fail to serialize the Web File object properly,
    // causing empty uploads to Supabase Storage.
    const frameBuffer = Buffer.from(await frame.arrayBuffer());

    // The service role bypasses storage RLS — safe after the checks above.
    const { data, error: uploadError } = await adminClient.storage
      .from("raw-captures")
      .upload(path, frameBuffer, {
        contentType: "image/jpeg",
        upsert: true,
      });

    if (uploadError) {
      console.error("[Upload API] Storage error:", uploadError);
      return NextResponse.json(
        { error: "The photo could not be stored. Try again." },
        { status: 400 }
      );
    }

    return NextResponse.json({
      success: true,
      path,
      data,
      metadata: {
        ...metadata,
        index,
      },
    });
  } catch (err) {
    console.error("[Upload API] Exception:", err);
    return NextResponse.json(
      { error: "The photo could not be stored. Try again." },
      { status: 500 }
    );
  }
}
