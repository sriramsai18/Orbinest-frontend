import { createClient } from "@/lib/supabase/client";

/**
 * The signed-in person's projects and rooms, kept in memory while they move
 * between dashboard pages, so a page they have been to opens without waiting.
 * Every page still asks the database again when it opens. Lives in the browser
 * only and is emptied on sign-out.
 */
const EMPTY = { loaded: false, failed: false, userId: null, projects: [], rooms: [] };
let state = EMPTY;
const listeners = new Set();
const put = (next) => { state = { ...state, ...next }; listeners.forEach((tell) => tell()); };
const merge = (list, row) => (list.some((x) => x.id === row.id) ? list.map((x) => (x.id === row.id ? { ...x, ...row } : x)) : [row, ...list]);

export const workspace = {
  subscribe: (tell) => { listeners.add(tell); return () => listeners.delete(tell); },
  get: () => state,
  onServer: () => EMPTY,

  /** Reads everything this person owns. The row rules say the same; the filter keeps the query small. */
  async refresh() {
    const supabase = createClient();
    const { data: { session } } = await supabase.auth.getSession();
    const userId = session?.user?.id;
    if (!userId) return put({ loaded: true, failed: true });
    const mine = (table) => supabase.from(table).select("*").eq("user_id", userId).order("created_at", { ascending: false });
    const [projects, rooms] = await Promise.all([mine("property_projects"), mine("projects")]);
    if (projects.error || rooms.error) return put({ loaded: true, failed: true });
    return put({ loaded: true, failed: false, userId, projects: projects.data || [], rooms: rooms.data || [] });
  },
  putProject: (row) => put({ projects: merge(state.projects, row) }),
  putRoom: (row) => put({ rooms: merge(state.rooms, row) }),
  dropProject: (id) => put({ projects: state.projects.filter((p) => p.id !== id), rooms: state.rooms.filter((r) => r.property_project_id !== id) }),
  dropRoom: (id) => put({ rooms: state.rooms.filter((r) => r.id !== id) }),
  forget: () => { state = EMPTY; listeners.forEach((tell) => tell()); },
};
