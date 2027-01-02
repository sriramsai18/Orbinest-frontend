"use client";

import { useEffect, useRef } from "react";

const SLOW_MS = 12_000, FAST_MS = 4_000;

/**
 * Calls `onRow` with each room that changes, as it changes (Supabase Realtime).
 * Row rules apply, so a studio only ever hears about its own rooms.
 *
 * If the live connection is missing or drops, `refresh` is called on a timer
 * instead, so the page keeps up either way.
 *
 * @param {Object} options
 * @param {import("@supabase/supabase-js").SupabaseClient} options.supabase
 * @param {string} options.filter  For example "id=eq.<room id>".
 * @param {boolean} [options.active]  False stops listening.
 * @param {(row: Object) => void} options.onRow
 * @param {() => void} options.refresh
 */
export function useLiveRows({ supabase, filter, active = true, onRow, refresh }) {
  const handlers = useRef({});
  handlers.current = { onRow, refresh };

  useEffect(() => {
    if (!active || !filter) return undefined;
    let channel = null, live = false, stopped = false, timer = 0;
    const look = () => {
      clearTimeout(timer);
      timer = setTimeout(() => { if (!document.hidden) handlers.current.refresh?.(); look(); }, live ? SLOW_MS : FAST_MS);
    };
    const seen = () => { if (!document.hidden) handlers.current.refresh?.(); };
    handlers.current.refresh?.();
    look();
    document.addEventListener("visibilitychange", seen);

    (async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (stopped) return;
      if (session) await supabase.realtime.setAuth(session.access_token);
      if (stopped) return;
      channel = supabase
        .channel(`rooms:${filter}:${Math.random().toString(36).slice(2, 8)}`)
        .on("postgres_changes", { event: "UPDATE", schema: "public", table: "projects", filter }, ({ new: row }) => handlers.current.onRow?.(row))
        .subscribe((status) => {
          const now = status === "SUBSCRIBED";
          if (now === live) return; // failed attempts repeat; they must not restart the timer
          live = now;
          if (now) handlers.current.refresh?.(); // anything missed while connecting
          look();
        });
    })().catch(() => {});

    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", seen);
      if (channel) supabase.removeChannel(channel);
    };
  }, [supabase, filter, active]);
}
