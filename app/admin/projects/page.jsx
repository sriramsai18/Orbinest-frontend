"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { AlertTriangle, MapPin, Plus, Ruler, Search, Trash2, User } from "lucide-react";
import { deleteRoomFiles } from "@/lib/deleteRoomFiles";
import { enteredArea } from "@/lib/floorplanComposer";
import { isStitched } from "@/lib/roomStatus";
import { workspace } from "@/lib/workspace";
import { useWorkspace } from "@/hooks/useWorkspace";
import { Page, Tag } from "@/components/ui/Page";
import Go from "@/components/ui/Go";
import Cover, { turnWithMouse } from "@/components/ui/Cover";
import { RoomTicks, StatusPill, StitchBar } from "@/components/ui/RoomStatus";
import ConfirmModal from "@/components/ConfirmModal";

const SEARCH_FROM = 6; // with fewer projects everything is in view anyway
const GRID = "grid grid-cols-[repeat(auto-fill,minmax(min(100%,19em),1fr))] gap-4 sm:gap-5";
const roomLink = (room) => (isStitched(room) ? `/admin/projects/${room.id}/edit` : `/admin/projects/${room.property_project_id}/rooms/new?room=${room.id}`);
const countOf = (rooms) => {
  const ready = rooms.filter((r) => r.status === "ready").length;
  if (!rooms.length) return "No rooms yet";
  return ready === rooms.length ? `${ready} ${ready === 1 ? "room" : "rooms"} ready` : `${ready} of ${rooms.length} rooms ready`;
};

function Facts({ project }) {
  return (
    <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate">
      {project.client_name && <span className="flex items-center gap-1.5"><User className="h-3.5 w-3.5" />{project.client_name}</span>}
      {project.location && <span className="flex items-center gap-1.5"><MapPin className="h-3.5 w-3.5" />{project.location}</span>}
      {enteredArea(project) && <span className="flex items-center gap-1.5"><Ruler className="h-3.5 w-3.5" />{enteredArea(project).toLocaleString()} sq ft</span>}
    </p>
  );
}

const Delete = ({ project, onDelete }) => (
  <button type="button" onClick={() => onDelete(project)} aria-label={`Delete ${project.name}`} className="corner right-2 top-2 flex h-11 w-11 items-center justify-center rounded-full bg-obsidian/70 hover:text-accent !absolute"><Trash2 className="h-4 w-4" /></button>
);

/** The newest project, large, with its rooms beside the picture. */
function Lead({ project, rooms, onDelete }) {
  const more = rooms.length - 5;
  return (
    <article data-card className="card grid lg:grid-cols-[1.75fr_1fr]" {...turnWithMouse}>
      <Cover room={rooms.find(isStitched)} large className="aspect-[16/10] sm:aspect-[21/10] lg:aspect-auto lg:min-h-[25rem]" />
      <div className="flex min-w-0 flex-col p-5 sm:p-6">
        <p className="flex flex-wrap gap-2"><Tag>{project.property_type}</Tag>{project.is_published && <Tag on>Published</Tag>}</p>
        <h2 className="mt-3 text-xl font-medium tracking-[-0.015em]"><Go href={`/admin/projects/${project.id}`} className="card-link">{project.name}</Go></h2>
        <div className="mt-2"><Facts project={project} /></div>
        <div className="mt-auto pt-6">
          <RoomTicks rooms={rooms} />
          <p className="mt-2 text-xs text-slate">{countOf(rooms)}</p>
          {rooms.length > 0 && (
            <ul className="mt-3 border-t border-alabaster/10">
              {rooms.slice(0, 5).map((room) => (
                <li key={room.id} className="border-b border-alabaster/10 last:border-0">
                  <Link href={roomLink(room)} className="flex min-h-[44px] items-center justify-between gap-3 hover:text-accent"><span className="truncate font-medium">{room.title}</span><StatusPill room={room} plain /></Link>
                </li>
              ))}
            </ul>
          )}
          {more > 0 && <p className="pt-2 text-xs text-slate">and {more} more</p>}
        </div>
      </div>
      <Delete project={project} onDelete={onDelete} />
    </article>
  );
}

function Card({ project, rooms, onDelete }) {
  return (
    <article data-card className="card flex h-full flex-col" {...turnWithMouse}>
      <Cover room={rooms.find(isStitched)} className="aspect-[16/9]" />
      <div className="flex flex-1 flex-col gap-2 p-4">
        <h2 className="text-base font-semibold leading-snug"><Go href={`/admin/projects/${project.id}`} className="card-link">{project.name}</Go></h2>
        <Facts project={project} />
        <div className="mt-auto pt-3">
          <RoomTicks rooms={rooms} />
          <p className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate">{countOf(rooms)}<span className="flex gap-2"><Tag>{project.property_type}</Tag>{project.is_published && <Tag on>Published</Tag>}</span></p>
        </div>
      </div>
      <Delete project={project} onDelete={onDelete} />
    </article>
  );
}

/** Rooms on the stitcher right now, whichever project they belong to. */
function Stitching({ rooms, projects }) {
  return (
    <section aria-label="Being stitched" className="mb-5 grid grid-cols-[repeat(auto-fit,minmax(min(100%,27em),1fr))] gap-4 sm:gap-5">
      {rooms.map((room) => (
        <article key={room.id} className="card p-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="min-w-0 truncate font-medium"><Link href={roomLink(room)} className="card-link">{room.title}<span className="font-normal text-slate">, {projects.find((p) => p.id === room.property_project_id)?.name}</span></Link></h2>
            <StatusPill room={room} plain />
          </div>
          <div className="mt-3"><StitchBar room={room} /></div>
        </article>
      ))}
    </section>
  );
}

/** Same boxes as the real page, so nothing jumps when the projects arrive. */
function Bones() {
  return (
    <div role="status" aria-label="Loading your projects" className="card grid lg:grid-cols-[1.75fr_1fr]">
      <div className="bone !rounded-none aspect-[16/10] sm:aspect-[21/10] lg:aspect-auto lg:min-h-[25rem]" />
      <div className="flex flex-col p-5 sm:p-6"><div className="bone h-6 w-20" /><div className="bone mt-4 h-7 w-3/4" /><div className="bone mt-4 h-4 w-1/2" /><div className="mt-auto space-y-3 pt-10"><div className="bone h-4 w-1/3" /><div className="bone h-9" /><div className="bone h-9" /></div></div>
    </div>
  );
}

export default function AdminProjectsPage() {
  const { supabase, loaded, failed, projects, rooms } = useWorkspace();
  const [problem, setProblem] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [find, setFind] = useState("");

  const roomsOf = useMemo(() => {
    const by = new Map();
    rooms.forEach((room) => by.set(room.property_project_id, [...(by.get(room.property_project_id) || []), room]));
    return (id) => by.get(id) || [];
  }, [rooms]);
  const stitching = rooms.filter((r) => r.status === "processing");
  const words = find.trim().toLowerCase();
  const shown = words ? projects.filter((p) => [p.name, p.client_name, p.location, p.property_type].some((v) => v?.toLowerCase().includes(words))) : projects;
  const [lead, ...others] = words ? [null, ...shown] : shown;

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setProblem(null);
    try {
      // Files first: the storage rules need the room rows to still exist.
      const { data: list, error: roomsError } = await supabase.from("projects").select("id").eq("property_project_id", deleteTarget.id);
      if (roomsError) throw roomsError;
      for (const room of list || []) await deleteRoomFiles(supabase, room.id);
      // Deleting the project also deletes its rooms (ON DELETE CASCADE).
      const { error: deleteError } = await supabase.from("property_projects").delete().eq("id", deleteTarget.id);
      if (deleteError) throw deleteError;
      workspace.dropProject(deleteTarget.id);
    } catch (err) {
      console.error("[projects] delete", err);
      setProblem(`${deleteTarget.name} could not be deleted. Try again.`);
    } finally {
      setDeleteTarget(null);
      setDeleting(false);
    }
  };

  return (
    <Page>
      <header className="mb-6 flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
        <h1 className="text-2xl font-medium tracking-[-0.02em]">Projects</h1>
        <div className="flex flex-1 items-center justify-end gap-2">
          {projects.length >= SEARCH_FROM && (
            <label className="relative hidden w-full max-w-[18rem] sm:block">
              <span className="sr-only">Find a project</span><Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate" aria-hidden="true" />
              <input type="search" value={find} onChange={(e) => setFind(e.target.value)} placeholder="Find a project" className="field !min-h-[44px] !rounded-full !py-2 !pl-10" />
            </label>
          )}
          <Go href="/admin/projects/new" className="btn btn-primary"><Plus />New Project</Go>
        </div>
      </header>

      {(failed || problem) && <p role="alert" className="notice mb-6"><AlertTriangle />{problem || "Your projects could not be loaded. Refresh the page to try again."}</p>}
      {!loaded && <Bones />}

      {loaded && !failed && projects.length === 0 && (
        <div className="card px-6 py-20 text-center">
          <span className="cover-empty" aria-hidden="true" />
          <div className="relative">
            <h2 className="text-xl font-medium">Start with one home</h2>
            <p className="mx-auto mt-2 max-w-[34em] text-slate">A project holds the rooms of one flat, villa or office. Add the first one, then capture a room with your phone.</p>
            <Go href="/admin/projects/new" className="btn btn-primary mt-6"><Plus />New Project</Go>
          </div>
        </div>
      )}

      {stitching.length > 0 && <Stitching rooms={stitching} projects={projects} />}
      {lead && <Lead project={lead} rooms={roomsOf(lead.id)} onDelete={setDeleteTarget} />}
      {others.length > 0 && <ul className={`${GRID} ${lead ? "mt-4 sm:mt-5" : ""}`}>{others.map((project) => <li key={project.id}><Card project={project} rooms={roomsOf(project.id)} onDelete={setDeleteTarget} /></li>)}</ul>}
      {words && others.length === 0 && <p role="status" className="py-16 text-center text-slate">No project matches “{find.trim()}”.</p>}

      <ConfirmModal
        open={Boolean(deleteTarget)} variant="danger" loading={deleting}
        title={`Delete ${deleteTarget?.name}?`} message="Its rooms, panoramas and photos are deleted too. This cannot be undone."
        confirmLabel="Delete Project" cancelLabel="Keep It"
        onConfirm={handleDelete} onCancel={() => !deleting && setDeleteTarget(null)}
      />
    </Page>
  );
}
