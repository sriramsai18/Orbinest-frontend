"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { AlertTriangle, Check, Copy, Download, ExternalLink, EyeOff, Globe, Loader2, MapPin, Plus, RefreshCw, Ruler, Trash2, User } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { deleteRoomFiles } from "@/lib/deleteRoomFiles";
import { useLiveRows } from "@/hooks/useLiveRows";
import ConfirmModal from "@/components/ConfirmModal";
import StatusDot from "@/components/ui/StatusDot";
import { BackLink, Page, Tag } from "@/components/ui/Page";
import { composeFlatFloorplan, enteredArea, FLOORPLANS_ENABLED, getBhkCompletionStatus } from "@/lib/floorplanComposer";
import { isStitched, needsReview } from "@/lib/roomStatus";
import { stageLabel } from "@/lib/stitchStages";

/** Progress of a room that is being stitched. */
function Progress({ room }) {
  const percent = room.status === "processing" ? room.progress || 0 : 0;
  return (
    <div className="flex h-full flex-col items-center justify-center gap-2 p-4 text-center">
      <svg viewBox="0 0 48 48" className="h-14 w-14 -rotate-90" aria-hidden="true">
        <circle cx="24" cy="24" r="20" fill="none" stroke="currentColor" strokeWidth="3" className="text-alabaster/10" />
        <circle cx="24" cy="24" r="20" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" pathLength="100" strokeDasharray={`${percent} 100`} className="text-accent transition-[stroke-dasharray] duration-500" />
      </svg>
      <p role="status" className="text-slate">{room.status === "capturing" ? "Waiting for photos" : `${stageLabel(room.stage || "queued")}${percent ? `, ${percent}%` : ""}`}</p>
    </div>
  );
}

export default function ProjectRoomsPage() {
  const { id: projectId } = useParams();
  const supabase = useMemo(() => createClient(), []);
  const [project, setProject] = useState(null);
  const [rooms, setRooms] = useState([]);
  const [loading, setLoading] = useState(true);
  const [problem, setProblem] = useState(null);
  const [copied, setCopied] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [drawing, setDrawing] = useState(false);
  const [ask, setAsk] = useState(null); // { kind: "delete" | "restitch", room }
  const [busy, setBusy] = useState(false);

  const loadRooms = useCallback(async () => {
    const { data, error } = await supabase.from("projects").select("*").eq("property_project_id", projectId).order("created_at", { ascending: false });
    if (error) setProblem("The rooms could not be loaded. Refresh the page to try again.");
    else setRooms(data || []);
  }, [supabase, projectId]);

  useEffect(() => {
    (async () => {
      const [{ data }] = await Promise.all([supabase.from("property_projects").select("*").eq("id", projectId).maybeSingle(), loadRooms()]);
      setProject(data);
      setLoading(false);
    })();
  }, [supabase, projectId, loadRooms]);

  useLiveRows({
    supabase, filter: `property_project_id=eq.${projectId}`, active: rooms.some((r) => ["processing", "capturing"].includes(r.status)),
    onRow: (row) => setRooms((all) => all.map((r) => (r.id === row.id ? { ...r, ...row } : r))), refresh: loadRooms,
  });

  const ready = useMemo(() => rooms.filter((r) => r.status === "ready"), [rooms]);
  const summary = useMemo(() => getBhkCompletionStatus(project?.property_type, rooms).summary, [project?.property_type, rooms]);
  const plan = useMemo(() => {
    if (!FLOORPLANS_ENABLED || !project || !ready.length) return null;
    return project.floorplan_svg || composeFlatFloorplan({ propertyProject: project, rooms: ready }).svg;
  }, [project, ready]);

  // Visitors can open the tour link only while the project is published.
  const togglePublish = async () => {
    const next = !project.is_published;
    setPublishing(true);
    setProblem(null);
    const { data, error } = await supabase.from("property_projects").update({ is_published: next }).eq("id", projectId).select("is_published").maybeSingle();
    setPublishing(false);
    if (error || !data) return setProblem(next ? "The tour could not be published. Try again." : "The tour is still public. Try again.");
    return setProject((p) => ({ ...p, is_published: data.is_published }));
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/projects/${projectId}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setProblem(`Copy this link by hand: ${window.location.origin}/projects/${projectId}`);
    }
  };

  const restitch = async (room) => {
    setProblem(null);
    const response = await fetch(`/api/projects/${room.id}/retry-stitch`, { method: "POST" }).catch(() => null);
    if (!response?.ok) return setProblem((await response?.json().catch(() => null))?.error || "Orbinest could not be reached. Try again.");
    return setRooms((all) => all.map((r) => (r.id === room.id ? { ...r, status: "processing", stage: "queued", progress: 0, error_message: null } : r)));
  };

  const confirmed = async () => {
    setBusy(true);
    setProblem(null);
    if (ask.kind === "restitch") await restitch(ask.room);
    else {
      try {
        // Files first: the storage rules need the room row to still exist.
        await deleteRoomFiles(supabase, ask.room.id);
        const { error } = await supabase.from("projects").delete().eq("id", ask.room.id);
        if (error) throw error;
        setRooms((all) => all.filter((r) => r.id !== ask.room.id));
      } catch (err) {
        console.error("[room] delete", err);
        setProblem(`${ask.room.title} could not be deleted. Try again.`);
      }
    }
    setBusy(false);
    setAsk(null);
  };

  const drawPlan = async () => {
    setDrawing(true);
    const response = await fetch(`/api/property-projects/${projectId}/floorplan`, { method: "POST" }).catch(() => null);
    const data = await response?.json().catch(() => null);
    setDrawing(false);
    if (!response?.ok) return setProblem("The floor plan could not be drawn. Try again.");
    return setProject((p) => ({ ...p, floorplan_svg: data.floorplan_svg }));
  };
  const downloadPlan = () => {
    const url = URL.createObjectURL(new Blob([plan], { type: "image/svg+xml;charset=utf-8" }));
    Object.assign(document.createElement("a"), { href: url, download: `${project.name.replace(/\s+/g, "_")}_floorplan.svg` }).click();
    URL.revokeObjectURL(url);
  };

  if (loading) return <div role="status" className="flex min-h-[100svh] items-center justify-center gap-3 bg-obsidian text-sm text-slate"><Loader2 className="h-5 w-5 animate-spin" />Loading the project</div>;
  if (!project) {
    return (
      <Page narrow>
        <BackLink href="/admin/projects">Projects</BackLink>
        <h1 className="text-2xl font-medium">Project not found</h1>
        <p className="mt-2 text-slate">It may have been deleted, or it belongs to another studio.</p>
      </Page>
    );
  }

  return (
    <Page>
      <BackLink href="/admin/projects">Projects</BackLink>
      <header className="mb-8 flex flex-wrap items-end justify-between gap-x-8 gap-y-5">
        <div className="min-w-0">
          <h1 className="text-2xl font-medium tracking-[-0.02em]">{project.name}</h1>
          <p className="mt-3 flex flex-wrap items-center gap-2">
            <Tag>{project.property_type}</Tag>
            <Tag>{summary}</Tag>
            <Tag on={project.is_published}>{project.is_published ? "Published" : "Private"}</Tag>
          </p>
          <p className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-slate">
            {project.client_name && <span className="flex items-center gap-1.5"><User className="h-4 w-4" />{project.client_name}</span>}
            {project.location && <span className="flex items-center gap-1.5"><MapPin className="h-4 w-4" />{project.location}</span>}
            {enteredArea(project) && <span className="flex items-center gap-1.5"><Ruler className="h-4 w-4" />{enteredArea(project).toLocaleString()} sq ft</span>}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <a href={`/projects/${projectId}`} target="_blank" rel="noreferrer" className="btn btn-quiet"><ExternalLink />{project.is_published ? "Open Tour" : "Preview Tour"}</a>
          {project.is_published && <button type="button" onClick={copyLink} className="btn btn-quiet">{copied ? <Check /> : <Copy />}{copied ? "Copied" : "Copy Link"}</button>}
          <button type="button" onClick={togglePublish} disabled={publishing || (!project.is_published && ready.length === 0)} className="btn btn-quiet" title={project.is_published ? "Make the tour private again" : ready.length ? "Anyone with the link can open the tour" : "Finish one room first"}>
            {publishing ? <Loader2 className="animate-spin" /> : project.is_published ? <EyeOff /> : <Globe />}{project.is_published ? "Unpublish" : "Publish"}
          </button>
          <Link href={`/admin/projects/${projectId}/rooms/new`} className="btn btn-primary"><Plus />Add Room</Link>
        </div>
      </header>

      {problem && <p role="alert" className="notice mb-6"><AlertTriangle />{problem}</p>}

      {plan && (
        <section className="mb-8 rounded-2xl border border-alabaster/10 bg-carbon p-4 sm:p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-medium">Floor plan</h2>
            <div className="flex gap-2">
              <button type="button" onClick={downloadPlan} className="btn btn-quiet"><Download />Download</button>
              <button type="button" onClick={drawPlan} disabled={drawing} className="btn btn-quiet">{drawing ? <Loader2 className="animate-spin" /> : <RefreshCw />}Draw Again</button>
            </div>
          </div>
          <div className="flex aspect-[16/10] items-center justify-center overflow-hidden sm:aspect-[21/10] [&_svg]:max-h-full [&_svg]:max-w-full" dangerouslySetInnerHTML={{ __html: plan }} />
        </section>
      )}

      {rooms.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-alabaster/20 px-6 py-20 text-center">
          <h2 className="text-xl font-medium">No rooms yet</h2>
          <p className="mx-auto mt-2 max-w-[32em] text-slate">Open this page on your phone, stand in the middle of a room and press Add Room.</p>
          <Link href={`/admin/projects/${projectId}/rooms/new`} className="btn btn-primary mt-6"><Plus />Add Room</Link>
        </div>
      ) : (
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,20em),1fr))] gap-4 sm:gap-5">
          {rooms.map((room) => {
            const spots = Array.isArray(room.hotspots) ? room.hotspots.length : 0;
            const done = isStitched(room), studio = `/admin/projects/${projectId}/rooms/new?room=${room.id}`;
            return (
              <li key={room.id} className="flex flex-col overflow-hidden rounded-2xl border border-alabaster/10 bg-carbon">
                <div className="relative aspect-[2/1] overflow-hidden bg-obsidian">
                  {done ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={room.thumbnail_url || room.panorama_url} alt={`360° picture of ${room.title}`} loading="lazy" className="h-full w-full object-cover" />
                  ) : room.status === "failed" ? (
                    <div className="flex h-full flex-col items-center justify-center gap-2 text-slate"><AlertTriangle className="h-6 w-6 text-accent" />Not stitched</div>
                  ) : <Progress room={room} />}
                  <StatusDot ready={room.status === "ready"} label={needsReview(room) ? "Look around before you publish" : room.status === "failed" ? "Not stitched" : "Not ready yet"} className="absolute bottom-2.5 right-2.5" />
                </div>
                <div className="flex flex-1 flex-col gap-1.5 p-4">
                  <div className="flex items-start justify-between gap-3">
                    <h2 className="text-base font-semibold leading-snug">{room.title}</h2>
                    <button type="button" onClick={() => setAsk({ kind: "delete", room })} aria-label={`Delete ${room.title}`} className="-mr-2 -mt-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-slate hover:text-accent"><Trash2 className="h-4 w-4" /></button>
                  </div>
                  <p className="text-slate">
                    {needsReview(room) ? "Some photos may not line up. Look around before you publish."
                      : room.status === "ready" ? (spots ? `${spots} ${spots === 1 ? "material" : "materials"} named` : "No materials named yet")
                      : room.status === "failed" ? room.error_message || "This room could not be stitched."
                      : room.status === "capturing" ? "The photos have not been sent yet." : "You can leave this page. The room carries on."}
                  </p>
                  <div className="-mx-2 mt-auto flex flex-wrap items-center gap-x-1 pt-2">
                    {done ? (
                      <>
                        <Link href={`/admin/projects/${room.id}/edit`} className="btn btn-text">Materials</Link>
                        <a href={`/projects/${room.id}`} target="_blank" rel="noreferrer" className="btn btn-text">{project.is_published && !needsReview(room) ? "Open" : "Preview"}</a>
                        {room.can_restitch !== false && <button type="button" onClick={() => setAsk({ kind: "restitch", room })} className="btn btn-text">Stitch Again</button>}
                      </>
                    ) : room.status === "failed" ? (
                      <>
                        {room.can_restitch !== false && <button type="button" onClick={() => restitch(room)} className="btn btn-text">Stitch Again</button>}
                        <Link href={studio} className="btn btn-text">Capture Again</Link>
                      </>
                    ) : <Link href={studio} className="btn btn-text">{room.status === "capturing" ? "Open Camera" : "Watch"}</Link>}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <ConfirmModal
        open={Boolean(ask)} variant={ask?.kind === "delete" ? "danger" : "default"} loading={busy}
        title={ask?.kind === "delete" ? `Delete ${ask?.room.title}?` : `Stitch ${ask?.room.title} again?`}
        message={ask?.kind === "delete" ? "Its panorama, photos and named materials are deleted too. This cannot be undone." : "The same photos are used. Visitors cannot open the room until it is finished."}
        confirmLabel={ask?.kind === "delete" ? "Delete Room" : "Stitch Again"} cancelLabel="Keep It"
        onConfirm={confirmed} onCancel={() => !busy && setAsk(null)}
      />
    </Page>
  );
}
