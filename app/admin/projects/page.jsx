"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Building2,
  FolderOpen,
  ImageOff,
  Loader2,
  MapPin,
  Plus,
  Ruler,
  Trash2,
  User,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { deleteRoomFiles } from "@/lib/deleteRoomFiles";
import { enteredArea } from "@/lib/floorplanComposer";
import SignOutButton from "@/components/SignOutButton";
import ConfirmModal from "@/components/ConfirmModal";

const TYPE_COLORS = {
  Studio:     "bg-violet-500/15 text-violet-300 border-violet-500/20",
  "1BHK":     "bg-sky-500/15 text-sky-300 border-sky-500/20",
  "2BHK":     "bg-emerald-500/15 text-emerald-300 border-emerald-500/20",
  "3BHK":     "bg-amber-500/15 text-amber-300 border-amber-500/20",
  "4BHK":     "bg-rose-500/15 text-rose-300 border-rose-500/20",
  Villa:      "bg-teal-500/15 text-teal-300 border-teal-500/20",
  Penthouse:  "bg-fuchsia-500/15 text-fuchsia-300 border-fuchsia-500/20",
  Duplex:     "bg-indigo-500/15 text-indigo-300 border-indigo-500/20",
  Office:     "bg-cyan-500/15 text-cyan-300 border-cyan-500/20",
  Commercial: "bg-orange-500/15 text-orange-300 border-orange-500/20",
};

export default function AdminProjectsPage() {
  const supabase = useMemo(() => createClient(), []);

  const [propertyProjects, setPropertyProjects] = useState([]);
  const [roomCounts, setRoomCounts] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Delete modal state
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    async function fetchData() {
      // Fetch property projects and room counts in parallel to avoid
      // a sequential await chain (saves ~100ms RTT).
      const { data: projects, error: projErr } = await supabase
        .from("property_projects")
        .select("*")
        .order("created_at", { ascending: false });

      if (projErr) {
        setError(projErr.message);
        setLoading(false);
        return;
      }

      setPropertyProjects(projects || []);

      // Fetch room counts in parallel with the next render cycle
      if (projects && projects.length > 0) {
        const ids = projects.map((p) => p.id);
        supabase
          .from("projects")
          .select("id, property_project_id")
          .in("property_project_id", ids)
          .then(({ data: rooms }) => {
            const counts = {};
            (rooms || []).forEach((r) => {
              counts[r.property_project_id] =
                (counts[r.property_project_id] || 0) + 1;
            });
            setRoomCounts(counts);
          });
      }

      setLoading(false);
    }
    fetchData();
  }, [supabase]);

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    setDeleting(true);

    try {
      // Files first: the storage rules need the room rows to still exist.
      const { data: rooms, error: roomsErr } = await supabase
        .from("projects")
        .select("id")
        .eq("property_project_id", deleteTarget.id);
      if (roomsErr) throw roomsErr;
      for (const room of rooms || []) await deleteRoomFiles(supabase, room.id);

      // Cascading delete will remove all rooms (projects rows) under this
      // property_project, thanks to ON DELETE CASCADE.
      const { error: delErr } = await supabase
        .from("property_projects")
        .delete()
        .eq("id", deleteTarget.id);

      if (delErr) throw delErr;

      setPropertyProjects((prev) =>
        prev.filter((p) => p.id !== deleteTarget.id)
      );
      setDeleteTarget(null);
    } catch (err) {
      alert(`Error deleting project: ${err.message || err}`);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="min-h-screen bg-black px-6 py-10 text-white sm:px-10">
      <div className="mx-auto max-w-6xl">
        {/* Header */}
        <header className="mb-10 flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs uppercase tracking-[0.2em] text-white/40">
              Orbinest° — Admin
            </p>
            <h1 className="mt-1 text-2xl font-medium">Projects</h1>
            <p className="mt-1 text-sm text-white/40">
              Manage your interior design projects and their 360° room tours.
            </p>
          </div>
          <div className="flex items-center gap-4">
            <Link
              href="/admin/projects/new"
              className="flex items-center gap-1.5 rounded-lg bg-white px-5 py-2.5 text-sm font-medium text-black transition-opacity hover:opacity-90"
            >
              <Plus className="h-4 w-4" />
              New Project
            </Link>
            <SignOutButton />
          </div>
        </header>

        {/* Error state */}
        {error && (
          <p className="text-sm text-red-400 bg-red-950/20 border border-red-900/50 rounded-lg p-4">
            Could not load projects: {error}
          </p>
        )}

        {/* Loading state */}
        {loading && (
          <div className="flex justify-center items-center py-20 text-white/40">
            <Loader2 className="h-8 w-8 animate-spin" />
            <span className="ml-3 text-sm">Loading projects…</span>
          </div>
        )}

        {/* Empty state */}
        {!loading && !error && propertyProjects.length === 0 && (
          <div className="rounded-xl border border-dashed border-white/15 px-6 py-20 text-center">
            <FolderOpen className="mx-auto h-8 w-8 text-white/30" />
            <p className="mt-4 text-sm text-white/50">
              No projects yet. Create your first property project to start
              adding 360° room tours.
            </p>
            <Link
              href="/admin/projects/new"
              className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-white px-5 py-2.5 text-sm font-medium text-black transition-opacity hover:opacity-90"
            >
              <Plus className="h-4 w-4" />
              Create Project
            </Link>
          </div>
        )}

        {/* Project Cards Grid */}
        {!loading && !error && propertyProjects.length > 0 && (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {propertyProjects.map((pp) => {
              const count = roomCounts[pp.id] || 0;
              const typeColor =
                TYPE_COLORS[pp.property_type] ||
                "bg-white/10 text-white/70 border-white/10";

              return (
                <Link
                  key={pp.id}
                  href={`/admin/projects/${pp.id}`}
                  className="group relative flex flex-col overflow-hidden rounded-xl border border-white/10 bg-white/[0.02] transition-all duration-300 hover:border-white/20 hover:bg-white/[0.04]"
                >
                  {/* Gradient header */}
                  <div className="relative h-28 overflow-hidden bg-gradient-to-br from-neutral-800/50 via-neutral-900 to-black">
                    <div className="absolute inset-0 flex items-center justify-center">
                      <Building2 className="h-10 w-10 text-white/[0.06] transition-transform duration-300 group-hover:scale-110" />
                    </div>
                    {/* Type badge */}
                    <span
                      className={`absolute left-3 top-3 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tracking-wide ${typeColor}`}
                    >
                      {pp.property_type}
                    </span>
                    {/* Delete button */}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setDeleteTarget(pp);
                      }}
                      className="absolute right-3 top-3 rounded-full p-1.5 text-white/30 opacity-0 transition-all hover:bg-red-950/40 hover:text-red-400 group-hover:opacity-100"
                      title="Delete project"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  {/* Card body */}
                  <div className="flex flex-1 flex-col p-4">
                    <h2 className="truncate text-sm font-semibold text-white">
                      {pp.name}
                    </h2>

                    <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-white/40">
                      {pp.client_name && (
                        <span className="flex items-center gap-1">
                          <User className="h-3 w-3" />
                          {pp.client_name}
                        </span>
                      )}
                      {pp.location && (
                        <span className="flex items-center gap-1">
                          <MapPin className="h-3 w-3" />
                          {pp.location}
                        </span>
                      )}
                      {enteredArea(pp) && (
                        <span className="flex items-center gap-1">
                          <Ruler className="h-3 w-3" />
                          {enteredArea(pp).toLocaleString()} sq ft
                        </span>
                      )}
                    </div>

                    <div className="mt-auto pt-4">
                      <span className="text-xs text-white/30">
                        {count} room{count !== 1 ? "s" : ""}
                      </span>
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </div>

      {/* Delete Confirm Modal */}
      <ConfirmModal
        open={!!deleteTarget}
        title="Delete Project"
        message={
          deleteTarget
            ? `Are you sure you want to delete "${deleteTarget.name}" and all its rooms? This action cannot be undone.`
            : ""
        }
        confirmLabel="Delete Project"
        cancelLabel="Keep it"
        variant="danger"
        loading={deleting}
        onConfirm={handleDeleteConfirm}
        onCancel={() => !deleting && setDeleteTarget(null)}
      />
    </div>
  );
}
