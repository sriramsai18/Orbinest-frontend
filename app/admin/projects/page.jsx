"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AlertTriangle, Loader2, MapPin, Plus, Ruler, Trash2, User } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { deleteRoomFiles } from "@/lib/deleteRoomFiles";
import { enteredArea } from "@/lib/floorplanComposer";
import { isStitched } from "@/lib/roomStatus";
import { Page, Tag } from "@/components/ui/Page";
import SignOutButton from "@/components/SignOutButton";
import ConfirmModal from "@/components/ConfirmModal";

export default function AdminProjectsPage() {
  const supabase = useMemo(() => createClient(), []);
  const [projects, setProjects] = useState([]);
  const [rooms, setRooms] = useState({}); // project id -> { count, cover }
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [problem, setProblem] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    (async () => {
      const [list, all] = await Promise.all([
        supabase.from("property_projects").select("*").order("created_at", { ascending: false }),
        supabase.from("projects").select("id, property_project_id, status, thumbnail_url"),
      ]);
      if (list.error) setError("Your projects could not be loaded. Refresh the page to try again.");
      const byProject = {};
      (all.data || []).forEach((room) => {
        const entry = (byProject[room.property_project_id] ||= { count: 0, cover: null });
        entry.count++;
        if (isStitched(room) && room.thumbnail_url) entry.cover ||= room.thumbnail_url;
      });
      setRooms(byProject);
      setProjects(list.data || []);
      setLoading(false);
    })();
  }, [supabase]);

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
      setProjects((all) => all.filter((p) => p.id !== deleteTarget.id));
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
      <header className="mb-8 flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
        <div>
          <p className="wordmark text-xs">Orbinest<span>°</span></p>
          <h1 className="mt-2 text-2xl font-medium tracking-[-0.02em]">Projects</h1>
        </div>
        <div className="flex items-center gap-2">
          <SignOutButton />
          <Link href="/admin/projects/new" className="btn btn-primary"><Plus />New Project</Link>
        </div>
      </header>

      {(error || problem) && <p role="alert" className="notice mb-6"><AlertTriangle />{error || problem}</p>}
      {loading && <p role="status" className="flex items-center justify-center gap-3 py-24 text-slate"><Loader2 className="h-5 w-5 animate-spin" />Loading your projects</p>}

      {!loading && !error && projects.length === 0 && (
        <div className="rounded-2xl border border-dashed border-alabaster/20 px-6 py-20 text-center">
          <h2 className="text-xl font-medium">Start with one home</h2>
          <p className="mx-auto mt-2 max-w-[34em] text-slate">A project holds the rooms of one flat, villa or office. Add the first one, then capture a room with your phone.</p>
          <Link href="/admin/projects/new" className="btn btn-primary mt-6"><Plus />New Project</Link>
        </div>
      )}

      {projects.length > 0 && (
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,19em),1fr))] gap-4 sm:gap-5">
          {projects.map((project) => {
            const { count = 0, cover } = rooms[project.id] || {};
            return (
              <li key={project.id} className="group relative overflow-hidden rounded-2xl border border-alabaster/10 bg-carbon transition-colors hover:border-alabaster/30">
                <Link href={`/admin/projects/${project.id}`} className="flex h-full flex-col">
                  <div className="aspect-[2/1] bg-[radial-gradient(circle_at_50%_120%,rgb(249_115_22_/_0.28),transparent_65%)]">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {cover && <img src={cover} alt="" loading="lazy" className="h-full w-full object-cover" />}
                  </div>
                  <div className="flex flex-1 flex-col gap-2 p-4">
                    <h2 className="pr-9 text-base font-semibold leading-snug">{project.name}</h2>
                    <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate">
                      {project.client_name && <span className="flex items-center gap-1.5"><User className="h-3.5 w-3.5" />{project.client_name}</span>}
                      {project.location && <span className="flex items-center gap-1.5"><MapPin className="h-3.5 w-3.5" />{project.location}</span>}
                      {enteredArea(project) && <span className="flex items-center gap-1.5"><Ruler className="h-3.5 w-3.5" />{enteredArea(project).toLocaleString()} sq ft</span>}
                    </p>
                    <p className="mt-auto flex flex-wrap items-center gap-2 pt-2">
                      <Tag>{project.property_type}</Tag>
                      <Tag>{count === 0 ? "No rooms yet" : `${count} ${count === 1 ? "room" : "rooms"}`}</Tag>
                      {project.is_published && <Tag on>Published</Tag>}
                    </p>
                  </div>
                </Link>
                <button
                  type="button" onClick={() => setDeleteTarget(project)} aria-label={`Delete ${project.name}`}
                  className="absolute right-2 top-2 flex h-11 w-11 items-center justify-center rounded-full bg-obsidian/70 text-alabaster transition-opacity hover:text-accent [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:focus-visible:opacity-100 [@media(hover:hover)]:group-hover:opacity-100"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)} variant="danger" loading={deleting}
        title={`Delete ${deleteTarget?.name}?`} message="Its rooms, panoramas and photos are deleted too. This cannot be undone."
        confirmLabel="Delete Project" cancelLabel="Keep It"
        onConfirm={handleDelete} onCancel={() => !deleting && setDeleteTarget(null)}
      />
    </Page>
  );
}
