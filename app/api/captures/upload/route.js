import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * POST /api/captures/upload
 *
 * Server-side upload endpoint that validates authentication and
 * uploads frames to Supabase Storage using the service-role client
 * (bypassing storage RLS) after confirming the caller is an admin.
 *
 * Body: FormData with:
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
    return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  }

  // Check if user is admin
  try {
    const { data: isAdmin, error } = await supabase.rpc("is_admin");
    if (error) throw error;
    if (!isAdmin) {
      return NextResponse.json({ error: "Not authorized." }, { status: 403 });
    }
  } catch (error) {
    return NextResponse.json({ error: "Service unavailable." }, { status: 503 });
  }

  try {
    const formData = await request.formData();
    const captureId = formData.get("captureId");
    const frame = formData.get("frame");
    const index = parseInt(formData.get("index"), 10);
    const metadataStr = formData.get("metadata");

    if (!captureId || !frame || isNaN(index)) {
      return NextResponse.json(
        { error: "Missing required fields: captureId, frame, index" },
        { status: 400 }
      );
    }

    const metadata = metadataStr ? JSON.parse(metadataStr) : {};
    const safeCaptureId = String(captureId).replace(/[^a-z0-9-]/gi, '');
    const path = `${safeCaptureId}/${String(index).padStart(3, "0")}.jpg`;

    // Convert Web File to Buffer to guarantee binary data is transmitted.
    // Some Node.js environments fail to serialize the Web File object properly,
    // causing empty uploads to Supabase Storage.
    const frameBuffer = Buffer.from(await frame.arrayBuffer());

    // Use the service-role admin client for the actual storage write.
    // This bypasses storage RLS — safe because we already verified the
    // caller is an authenticated admin above.
    const adminClient = createAdminClient();
    const { data, error: uploadError } = await adminClient.storage
      .from("raw-captures")
      .upload(path, frameBuffer, {
        contentType: "image/jpeg",
        upsert: true,
      });

    if (uploadError) {
      console.error("[Upload API] Storage error:", uploadError);
      return NextResponse.json(
        { error: uploadError.message },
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
      { error: err.message || "Upload failed" },
      { status: 500 }
    );
  }
}
