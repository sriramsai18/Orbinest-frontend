"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { AlertTriangle, Camera, Loader2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { workspace } from "@/lib/workspace";
import { deleteRoomFiles } from "@/lib/deleteRoomFiles";
import { BHK_CONFIGS } from "@/lib/floorplanComposer";
import { BackLink, Page } from "@/components/ui/Page";

const Opening = () => <div role="status" className="fixed inset-0 z-50 flex items-center justify-center gap-3 bg-obsidian text-sm text-slate"><Loader2 className="h-5 w-5 animate-spin" />Opening the camera screen</div>;
const CaptureStudio = dynamic(() => import("@/components/capture/CaptureStudio"), { ssr: false, loading: Opening });

const STYLES = ["Modern", "Minimalist", "Scandinavian", "Industrial", "Bohemian", "Classic", "Contemporary", "Coastal"];

/**
 * Name a room, then capture and stitch it on one screen.
 * ?room=<id> opens that screen for a room that exists already.
 */
function NewRoom() {
  const { id: projectId } = useParams();
  const wanted = useSearchParams().get("room");
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const [project, setProject] = useState(null);
  const [room, setRoom] = useState(null);
  const [fresh, setFresh] = useState(false); // made on this page, so cancelling removes it
  const [round, setRound] = useState(0);
  const [title, setTitle] = useState("");
  const [style, setStyle] = useState(STYLES[0]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const back = `/admin/projects/${projectId}`;

  useEffect(() => {
    const known = workspace.get().projects.find((p) => p.id === projectId); // there already when coming from the project page
    if (known) setProject(known);
    else supabase.from("property_projects").select("*").eq("id", projectId).maybeSingle().then(({ data }) => setProject(data || {}));
    if (!wanted) return;
    supabase.from("projects").select("*").eq("id", wanted).eq("property_project_id", projectId).maybeSingle()
      .then(({ data }) => (data ? setRoom((r) => r || data) : setError("That room was not found.")));
  }, [supabase, projectId, wanted]);

  async function handleCreate(event) {
    event.preventDefault();
    if (!title.trim()) return setError("Give the room a name.");
    setError(null);
    setBusy(true);
    const { data, error: insertError } = await supabase
      .from("projects")
      .insert({ title: title.trim(), location: project?.location || null, style_category: style, status: "capturing", property_project_id: projectId })
      .select().single();
    setBusy(false);
    if (insertError) {
      console.error("[new room]", insertError);
      return setError("The room could not be saved. Check your connection and try again.");
    }
    setFresh(true);
    setRoom(data);
    // A reload comes back to this room and not to an empty form.
    return window.history.replaceState(null, "", `?room=${data.id}`);
  }

  const leave = useCallback(() => router.push(back), [router, back]);
  const discard = useCallback(async () => {
    await deleteRoomFiles(supabase, room.id);
    await supabase.from("projects").delete().eq("id", room.id);
  }, [supabase, room]);
  const restart = useCallback(async () => {
    const reset = { status: "capturing", stage: null, progress: 0, error_message: null, can_restitch: true };
    await supabase.from("projects").update(reset).eq("id", room.id);
    setRoom((r) => ({ ...r, ...reset }));
    setRound((n) => n + 1);
  }, [supabase, room]);

  if (room) {
    return <CaptureStudio key={`${room.id}-${round}`} room={room} projectName={project?.name} onLeave={leave} onDiscard={fresh ? discard : undefined} onRestart={restart} />;
  }
  if (wanted && !error) return <Opening />;

  const ideas = BHK_CONFIGS[project?.property_type]?.roomSuggestions || [];
  return (
    <Page narrow>
      <BackLink href={back}>{project?.name || "Project"}</BackLink>
      <h1 className="text-2xl font-medium tracking-[-0.02em]">Which room is it?</h1>
      <p className="mt-2 text-slate">Name it here, then walk in with your phone.</p>

      <form onSubmit={handleCreate} className="mt-8 space-y-6" noValidate>
        <div>
          <label htmlFor="title" className="label">Room</label>
          <input id="title" type="text" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Living room" autoComplete="off" disabled={busy} className="field" />
          {!project && <div className="mt-3 h-[44px]" /> /* keeps the place of the suggestions */}
          {ideas.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-2">
              {ideas.map((idea) => (
                <button key={idea} type="button" aria-pressed={title === idea} onClick={() => setTitle(idea)} className={`min-h-[44px] rounded-full border px-4 ${title === idea ? "border-accent bg-accent/10" : "border-alabaster/15 text-slate hover:border-alabaster/40"}`}>{idea}</button>
              ))}
            </div>
          )}
        </div>
        <div>
          <label htmlFor="style" className="label">Style</label>
          <select id="style" value={style} onChange={(e) => setStyle(e.target.value)} disabled={busy} className="field">
            {STYLES.map((option) => <option key={option} className="bg-carbon">{option}</option>)}
          </select>
        </div>
        {error && <p role="alert" className="notice"><AlertTriangle />{error}</p>}
        <button type="submit" disabled={busy} className="btn btn-primary min-h-[48px] w-full sm:w-auto">{busy ? <Loader2 className="animate-spin" /> : <Camera />}{busy ? "Saving" : "Open Camera"}</button>
      </form>
    </Page>
  );
}

export default function NewRoomPage() {
  return <Suspense fallback={<Opening />}><NewRoom /></Suspense>;
}
