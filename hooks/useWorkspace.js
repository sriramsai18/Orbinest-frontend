"use client";

import { useEffect, useMemo, useSyncExternalStore } from "react";
import { createClient } from "@/lib/supabase/client";
import { useLiveRows } from "@/hooks/useLiveRows";
import { workspace } from "@/lib/workspace";

const HOUR = 3_600_000;
/** Being stitched, or named within the last hour and probably being photographed right now. */
const moving = (room) => room.status === "processing" || (room.status === "capturing" && Date.now() - Date.parse(room.created_at) < HOUR);

/** Projects and rooms of the signed-in person, kept up to date while anything is being stitched. */
export function useWorkspace() {
  const supabase = useMemo(() => createClient(), []);
  const data = useSyncExternalStore(workspace.subscribe, workspace.get, workspace.onServer);
  useEffect(() => { workspace.refresh(); }, []);
  useLiveRows({
    supabase, filter: data.userId && `user_id=eq.${data.userId}`, active: data.rooms.some(moving),
    onRow: workspace.putRoom, refresh: workspace.refresh,
  });
  return { supabase, ...data };
}
