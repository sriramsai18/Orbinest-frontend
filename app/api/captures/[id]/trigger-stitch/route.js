import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

/**
 * POST /api/captures/:id/trigger-stitch
 *
 * The browser cannot call the stitching worker directly — that would mean
 * shipping the worker's shared secret in client-side JS. Instead the
 * (already-authenticated, already-RLS-checked) browser client writes the
 * `captures` row itself, then calls this route, which re-validates the
 * session server-side and relays a single authenticated request to the
 * worker. The worker responds immediately (202) and does the actual
 * stitching in the background.
 *
 * @param {Request} request
 * @param {{ params: Promise<{ id: string }> }} context
 */
export async function POST(request, { params }) {
  const { id } = await params;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  }

  const { data: capture, error: fetchError } = await supabase
    .from("captures")
    .select("id, project_id, status, user_id")
    .eq("id", id)
    .single();

  if (fetchError || !capture) {
    return NextResponse.json({ error: "Capture not found." }, { status: 404 });
  }

  // Check that user owns this capture
  if (capture.user_id !== user.id) {
    return NextResponse.json({ error: "Not authorized to trigger stitch for this capture." }, { status: 403 });
  }

  const workerUrl = process.env.STITCH_WORKER_URL;
  const workerSecret = process.env.STITCH_WORKER_SECRET;

  if (!workerUrl || !workerSecret) {
    return NextResponse.json(
      { error: "Stitching worker is not configured (STITCH_WORKER_URL / STITCH_WORKER_SECRET)." },
      { status: 500 }
    );
  }

  try {
    const workerResponse = await fetch(`${workerUrl.replace(/\/$/, "")}/stitch`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Worker-Secret": workerSecret,
      },
      body: JSON.stringify({ capture_id: capture.id, project_id: capture.project_id }),
    });

    if (!workerResponse.ok) {
      const body = await workerResponse.text();
      throw new Error(`Worker responded ${workerResponse.status}: ${body}`);
    }
  } catch (err) {
    return NextResponse.json(
      { error: `Could not reach the stitching worker: ${err.message}` },
      { status: 502 }
    );
  }

  return NextResponse.json({ status: "queued" }, { status: 202 });
}
