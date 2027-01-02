import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { queueCapture } from "@/lib/stitchQueue";

const number = (value, limit) => (Number.isFinite(value) ? Math.max(-limit, Math.min(limit, value)) : 0);
const word = (value) => (typeof value === "string" ? value.slice(0, 40) : null);

/**
 * POST /api/captures/:id/trigger-stitch   { frames: [{ index, pitch, yaw, roll, ... }] }
 *
 * Called once every photo is uploaded. Saves the camera angles and moves the
 * capture from "uploading" to "queued", where the stitching worker picks it up.
 */
export async function POST(request, { params }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in again to continue." }, { status: 401 });

  // Row rules only return captures of the caller's own organization.
  const { data: capture } = await supabase
    .from("captures").select("id, project_id, status, user_id, frames").eq("id", id).maybeSingle();
  if (!capture) return NextResponse.json({ error: "This capture was not found." }, { status: 404 });
  if (capture.user_id !== user.id) return NextResponse.json({ error: "Only the person who took these photos can send them." }, { status: 403 });
  if (["stitching", "processing", "completed", "complete"].includes(capture.status)) {
    return NextResponse.json({ status: capture.status }, { status: 202 });
  }

  const body = await request.json().catch(() => ({}));
  const sent = Array.isArray(body.frames) ? body.frames : [];
  const frames = new Map();
  for (const f of sent.slice(0, 300)) {
    if (!Number.isInteger(f?.index) || f.index < 0 || f.index > 999) continue;
    frames.set(f.index, {
      // The path is rebuilt here, so a capture can only ever point at its own photos.
      index: f.index, path: `${capture.id}/${String(f.index).padStart(3, "0")}.jpg`,
      pitch: number(f.pitch, 90), yaw: number(f.yaw, 180), roll: number(f.roll, 180),
      target_pitch: number(f.target_pitch, 90), target_yaw: number(f.target_yaw, 180),
      target_id: word(f.target_id), ring: word(f.ring),
    });
  }
  const list = [...frames.values()].sort((a, b) => a.index - b.index);
  if (!list.length && !capture.frames?.length) {
    return NextResponse.json({ error: "No photos were sent with this capture." }, { status: 400 });
  }

  const problem = await queueCapture(capture, list.length ? { frames: list, frame_count: list.length } : {});
  if (problem) {
    console.error("[trigger-stitch]", problem);
    return NextResponse.json({ error: "The room could not be queued. Try again." }, { status: 500 });
  }
  return NextResponse.json({ status: "queued" }, { status: 202 });
}
