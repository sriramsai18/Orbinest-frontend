/**
 * Deletes every stored file of a room: panorama, thumbnail, floorplan and the
 * raw photos of all its captures. Call it before deleting the room's row,
 * because the storage rules look up that row to check who owns the files.
 *
 * @param {import("@supabase/supabase-js").SupabaseClient} supabase
 * @param {string} roomId
 */
export async function deleteRoomFiles(supabase, roomId) {
  const remove = async (bucket, paths) => {
    if (paths.length === 0) return;
    const { error } = await supabase.storage.from(bucket).remove(paths);
    if (error) throw error;
  };

  // {room id}.webp, {room id}_thumb.webp, {room id}_floorplan.svg
  const { data: finished, error: listError } = await supabase.storage
    .from("panoramas")
    .list("", { search: roomId });
  if (listError) throw listError;
  await remove("panoramas", (finished || []).map((file) => file.name).filter((name) => name.startsWith(roomId)));

  const { data: captures, error: captureError } = await supabase
    .from("captures")
    .select("id")
    .eq("project_id", roomId);
  if (captureError) throw captureError;
  for (const capture of captures || []) {
    const { data: photos, error: photosError } = await supabase.storage
      .from("raw-captures")
      .list(capture.id, { limit: 1000 });
    if (photosError) throw photosError;
    await remove("raw-captures", (photos || []).map((photo) => `${capture.id}/${photo.name}`));
  }
}
