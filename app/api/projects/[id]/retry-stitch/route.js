import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function POST(request, { params }) {
  const { id } = await params;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  }

  // 1. Verify project ownership (relies on RLS for row access)
  const { data: project, error: projectError } = await supabase
    .from("projects")
    .select("id")
    .eq("id", id)
    .single();

  if (projectError || !project) {
    return NextResponse.json({ error: "Project not found." }, { status: 404 });
  }

  // 2. Find most recent capture for this project
  const { data: capture, error: captureError } = await supabase
    .from("captures")
    .select("id")
    .eq("project_id", id)
    .order("created_at", { ascending: false })
    .limit(1)
    .single();

  if (captureError || !capture) {
    return NextResponse.json({ error: "No capture data found to restitch." }, { status: 404 });
  }

  // 3. Reset project status to processing so UI shows loading state
  await supabase
    .from("projects")
    .update({ status: "processing", error_message: null })
    .eq("id", id);

  // 4. Trigger worker
  const workerUrl = process.env.STITCH_WORKER_URL;
  const workerSecret = process.env.STITCH_WORKER_SECRET;

  if (!workerUrl || !workerSecret) {
    return NextResponse.json(
      { error: "Stitching worker is not configured." },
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
      body: JSON.stringify({ capture_id: capture.id, project_id: id }),
    });

    if (!workerResponse.ok) {
      const body = await workerResponse.text();
      // Revert status on immediate rejection
      await supabase
        .from("projects")
        .update({ status: "failed", error_message: `Worker rejected: ${workerResponse.status}` })
        .eq("id", id);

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
