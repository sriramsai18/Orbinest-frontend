import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Puts a capture in the stitching queue. Server only.
 *
 * Call it after checking that the signed-in person may use this capture: the
 * service role used here can change any row. Both updates are also limited to
 * rows of that person.
 *
 * @param {{ id: string, project_id: string }} capture
 * @param {string} userId  The signed-in owner.
 * @param {Object} [changes]  Extra columns to save on the capture.
 * @returns {Promise<string|null>} what went wrong, or null
 */
export async function queueCapture(capture, userId, changes = {}) {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("captures")
    .update({ ...changes, status: "queued", error_message: null, attempts: 0, worker: null })
    .eq("id", capture.id).eq("user_id", userId)
    .select("id");
  if (error || !data?.length) return error?.message || "The capture was not found.";

  const { error: roomError } = await admin
    .from("projects")
    .update({ status: "processing", stage: "queued", progress: 0, error_message: null })
    .eq("id", capture.project_id).eq("user_id", userId);
  if (roomError) return roomError.message;

  await wakeWorker();
  return null;
}

/**
 * The worker looks for new rooms every few seconds by itself. If the website
 * can reach it, this saves those seconds. Any failure here is harmless.
 */
async function wakeWorker() {
  const url = process.env.STITCH_WORKER_URL || process.env.NEXT_PUBLIC_STITCHER_URL;
  const secret = process.env.STITCH_WORKER_SECRET;
  if (!url || !secret) return;
  try {
    await fetch(`${url.replace(/\/$/, "")}/stitch`, {
      method: "POST", headers: { "X-Worker-Secret": secret }, signal: AbortSignal.timeout(2500),
    });
  } catch {
    // it will find the room on its next look
  }
}
