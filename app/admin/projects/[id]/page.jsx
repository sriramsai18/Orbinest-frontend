"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  Building2,
  CheckCircle2,
  Compass,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  Globe,
  ImageOff,
  Layers,
  Loader2,
  Map,
  MapPin,
  Pencil,
  Plus,
  RefreshCw,
  Ruler,
  Sparkles,
  Trash2,
  User,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import ConfirmModal from "@/components/ConfirmModal";
import {
  composeFlatFloorplan,
  enteredArea,
  FLOORPLANS_ENABLED,
  getBhkCompletionStatus,
} from "@/lib/floorplanComposer";
import { isStitched, needsReview } from "@/lib/roomStatus";

const TYPE_COLORS = {
  Studio: "bg-violet-500/15 text-violet-300 border-violet-500/20",
  "1BHK": "bg-sky-500/15 text-sky-300 border-sky-500/20",
  "2BHK": "bg-emerald-500/15 text-emerald-300 border-emerald-500/20",
  "3BHK": "bg-amber-500/15 text-amber-300 border-amber-500/20",
  "4BHK": "bg-rose-500/15 text-rose-300 border-rose-500/20",
  Villa: "bg-teal-500/15 text-teal-300 border-teal-500/20",
  Penthouse: "bg-fuchsia-500/15 text-fuchsia-300 border-fuchsia-500/20",
  Duplex: "bg-indigo-500/15 text-indigo-300 border-indigo-500/20",
  Office: "bg-cyan-500/15 text-cyan-300 border-cyan-500/20",
  Commercial: "bg-orange-500/15 text-orange-300 border-orange-500/20",
};

export default function ProjectRoomsPage() {
  const { id: propertyProjectId } = useParams();
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);

  const [propertyProject, setPropertyProject] = useState(null);
  const [rooms, setRooms] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Whole-Flat Floorplan State
  const [floorplanSvg, setFloorplanSvg] = useState(null);
  const [showCompletionModal, setShowCompletionModal] = useState(false);
  const [generatingFloorplan, setGeneratingFloorplan] = useState(false);
  const [floorplanToast, setFloorplanToast] = useState(null);

  // Delete modal state
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const [publishing, setPublishing] = useState(false);

  useEffect(() => {
    async function fetchData() {
      // 1. Fetch the parent property project
      const { data: pp, error: ppErr } = await supabase
        .from("property_projects")
        .select("*")
        .eq("id", propertyProjectId)
        .single();

      if (ppErr || !pp) {
        setError("Project not found.");
        setLoading(false);
        return;
      }
      setPropertyProject(pp);
      if (pp.floorplan_svg) {
        setFloorplanSvg(pp.floorplan_svg);
      }

      // 2. Fetch rooms under this project
      const { data: roomData, error: roomErr } = await supabase
        .from("projects")
        .select("*")
        .eq("property_project_id", propertyProjectId)
        .order("created_at", { ascending: false });

      if (roomErr) {
        setError(roomErr.message);
      } else {
        const fetchedRooms = roomData || [];
        setRooms(fetchedRooms);

        // Auto-generate floorplan preview if not saved yet and ready rooms exist
        if (FLOORPLANS_ENABLED && !pp.floorplan_svg) {
          const ready = fetchedRooms.filter((r) => r.status === "ready");
          if (ready.length > 0) {
            const comp = composeFlatFloorplan({ propertyProject: pp, rooms: ready });
            setFloorplanSvg(comp.svg);
          }
        }
      }
      setLoading(false);
    }
    fetchData();
  }, [supabase, propertyProjectId]);

  const readyRooms = useMemo(() => rooms.filter((r) => r.status === "ready"), [rooms]);

  const bhkStatus = useMemo(
    () => getBhkCompletionStatus(propertyProject?.property_type, rooms),
    [propertyProject?.property_type, rooms]
  );

  const handleGenerateFloorplan = async () => {
    setGeneratingFloorplan(true);
    setFloorplanToast(null);

    try {
      const response = await fetch(`/api/property-projects/${propertyProjectId}/floorplan`, {
        method: "POST",
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "Failed to generate floorplan");
      }

      setFloorplanSvg(data.floorplan_svg);
      setPropertyProject((prev) => ({
        ...prev,
        total_area_sqft: data.total_area_sqft,
        floorplan_svg: data.floorplan_svg,
      }));
      setShowCompletionModal(false);
      setFloorplanToast("Whole-flat floorplan successfully generated and linked to 360° tour!");
      setTimeout(() => setFloorplanToast(null), 4000);
    } catch (err) {
      alert(`Floorplan generation error: ${err.message || err}`);
    } finally {
      setGeneratingFloorplan(false);
    }
  };

  const handleDownloadSvg = () => {
    if (!floorplanSvg) return;
    const blob = new Blob([floorplanSvg], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${(propertyProject?.name || "flat").replace(/\s+/g, "_")}_floorplan.svg`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  // Polling database for rooms actively being captured or stitched.
  // "capturing" = frames being uploaded; "processing" = worker stitching.
  // We poll for both so the dashboard updates through the full
  // capturing → processing → ready/failed lifecycle.
  useEffect(() => {
    const hasActiveRoom = rooms.some(
      (r) => r.status === "processing" || r.status === "capturing"
    );
    if (!hasActiveRoom) return undefined;

    let active = true;
    const intervalId = setInterval(async () => {
      const { data, error: pollError } = await supabase
        .from("projects")
        .select("*")
        .eq("property_project_id", propertyProjectId)
        .order("created_at", { ascending: false });

      if (pollError || !active) return;
      setRooms(data || []);
    }, 3000);

    return () => {
      active = false;
      clearInterval(intervalId);
    };
  }, [rooms, supabase, propertyProjectId]);


  const handleDeleteRoom = async () => {
    if (!deleteTarget) return;
    setDeleting(true);

    try {
      // 1. Delete panorama from storage if it exists
      if (deleteTarget.panorama_url) {
        const storagePathMatch = deleteTarget.panorama_url.match(
          /panoramas\/(.+)$/
        );
        if (storagePathMatch && storagePathMatch[1]) {
          await supabase.storage
            .from("panoramas")
            .remove([storagePathMatch[1]]);
        }
      }

      // 2. Delete raw frames for all captures associated with this project
      const { data: captures } = await supabase
        .from("captures")
        .select("id")
        .eq("project_id", deleteTarget.id);

      if (captures && captures.length > 0) {
        for (const capture of captures) {
          const { data: files } = await supabase.storage
            .from("raw-captures")
            .list(capture.id);

          if (files && files.length > 0) {
            const filePaths = files.map((file) => `${capture.id}/${file.name}`);
            await supabase.storage.from("raw-captures").remove(filePaths);
          }
        }
      }

      // 3. Delete the room row (this will cascade delete the capture rows if foreign keys are set up, 
      // but we do it manually or let cascade handle it)
      const { error: delErr } = await supabase
        .from("projects")
        .delete()
        .eq("id", deleteTarget.id);

      if (delErr) throw delErr;

      setRooms((prev) => prev.filter((r) => r.id !== deleteTarget.id));
      setDeleteTarget(null);
    } catch (err) {
      alert(`Error deleting room: ${err.message || err}`);
    } finally {
      setDeleting(false);
    }
  };

  // Visitors can open the tour link only while the project is published.
  const handleTogglePublish = async () => {
    const next = !propertyProject.is_published;
    setPublishing(true);
    const { data, error: publishError } = await supabase
      .from("property_projects")
      .update({ is_published: next })
      .eq("id", propertyProjectId)
      .select("is_published")
      .maybeSingle();
    setPublishing(false);
    if (publishError || !data) {
      alert(`Could not ${next ? "publish" : "unpublish"}: ${publishError?.message || "no permission"}`);
      return;
    }
    setPropertyProject((prev) => ({ ...prev, is_published: data.is_published }));
  };

  const handleRetryStitch = async (roomId) => {
    try {
      const response = await fetch(`/api/projects/${roomId}/retry-stitch`, {
        method: "POST",
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error || "Retry failed");
      }

      // Update UI optimistically
      setRooms((prev) =>
        prev.map((r) =>
          r.id === roomId
            ? { ...r, status: "processing", error_message: null }
            : r
        )
      );
    } catch (err) {
      alert(`Error retrying stitch: ${err.message || err}`);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-black text-white/40">
        <Loader2 className="h-8 w-8 animate-spin" />
        <span className="ml-3 text-sm">Loading project…</span>
      </div>
    );
  }

  if (error || !propertyProject) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-black text-white">
        <AlertTriangle className="h-6 w-6 text-amber-400" />
        <p className="text-sm text-white/60">{error || "Project not found."}</p>
        <button
          type="button"
          onClick={() => router.push("/admin/projects")}
          className="rounded-lg bg-white px-4 py-2 text-sm font-medium text-black"
        >
          Back to Projects
        </button>
      </div>
    );
  }

  const typeColor =
    TYPE_COLORS[propertyProject.property_type] ||
    "bg-white/10 text-white/70 border-white/10";

  return (
    <div className="min-h-screen bg-black px-6 py-10 text-white sm:px-10">
      <div className="mx-auto max-w-6xl">
        {/* Back link */}
        <button
          type="button"
          onClick={() => router.push("/admin/projects")}
          className="mb-6 flex items-center gap-1.5 text-xs text-white/40 transition-colors hover:text-white/70"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          All Projects
        </button>

        {/* Project Header Card */}
        <div className="mb-8 rounded-2xl border border-white/10 bg-white/[0.02] p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="flex items-center gap-3">
                <h1 className="text-2xl font-medium text-white">
                  {propertyProject.name}
                </h1>
                <span
                  className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tracking-wide ${typeColor}`}
                >
                  {propertyProject.property_type}
                </span>
                <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-0.5 text-[11px] font-mono text-[#B9975B]">
                  {bhkStatus.summary}
                </span>
                <span
                  className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                    propertyProject.is_published
                      ? "border-emerald-500/30 bg-emerald-500/15 text-emerald-300"
                      : "border-white/10 bg-white/5 text-white/60"
                  }`}
                >
                  {propertyProject.is_published ? "Published" : "Private"}
                </span>
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-sm text-white/40">
                {propertyProject.client_name && (
                  <span className="flex items-center gap-1.5">
                    <User className="h-3.5 w-3.5" />
                    {propertyProject.client_name}
                  </span>
                )}
                {propertyProject.location && (
                  <span className="flex items-center gap-1.5">
                    <MapPin className="h-3.5 w-3.5" />
                    {propertyProject.location}
                  </span>
                )}
                {enteredArea(propertyProject) && (
                  <span className="flex items-center gap-1.5">
                    <Ruler className="h-3.5 w-3.5" />
                    {enteredArea(propertyProject).toLocaleString()} sq ft total
                  </span>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <a
                href={`/projects/${propertyProjectId}`}
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-1.5 rounded-lg border border-[#B9975B]/40 bg-[#B9975B]/10 px-4 py-2.5 text-sm font-medium text-[#B9975B] transition-colors hover:bg-[#B9975B]/20"
              >
                <Eye className="h-4 w-4" />
                {propertyProject.is_published ? "View live tour" : "Preview tour"}
                <ExternalLink className="h-3.5 w-3.5 opacity-60" />
              </a>

              <button
                type="button"
                onClick={handleTogglePublish}
                disabled={publishing || (!propertyProject.is_published && readyRooms.length === 0)}
                title={
                  propertyProject.is_published
                    ? "Make this tour private again"
                    : readyRooms.length === 0
                      ? "You need at least one finished room first"
                      : "Anyone with the link will be able to open this tour"
                }
                className="flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-4 py-2.5 text-sm font-medium text-white/80 transition-colors hover:bg-white/10 hover:text-white disabled:opacity-40"
              >
                {publishing ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : propertyProject.is_published ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Globe className="h-4 w-4" />
                )}
                {propertyProject.is_published ? "Unpublish" : "Publish"}
              </button>

              <Link
                href={`/admin/projects/${propertyProjectId}/rooms/new`}
                className="flex items-center gap-1.5 rounded-lg bg-white px-5 py-2.5 text-sm font-medium text-black transition-opacity hover:opacity-90"
              >
                <Plus className="h-4 w-4" />
                Add Room
              </Link>
            </div>
          </div>
        </div>

        {/* Floorplan Toast Notification */}
        {floorplanToast && (
          <div className="mb-6 flex items-center gap-2.5 rounded-xl border border-emerald-500/30 bg-emerald-950/40 px-4 py-3 text-sm text-emerald-300 backdrop-blur-md">
            <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
            <span>{floorplanToast}</span>
          </div>
        )}

        {/* ── WHOLE-FLAT ARCHITECTURAL FLOORPLAN SECTION ───────────── */}
        {FLOORPLANS_ENABLED && readyRooms.length > 0 && (
          <div className="mb-10 rounded-2xl border border-white/10 bg-white/[0.02] p-6">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/5 pb-4 mb-6">
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#B9975B]/10 text-[#B9975B]">
                  <Map className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-base font-medium text-white flex items-center gap-2">
                    Whole-Flat Architectural Floorplan
                    <span className="rounded-full bg-[#B9975B]/20 px-2.5 py-0.5 text-[10px] font-semibold text-[#B9975B] uppercase tracking-wider">
                      {propertyProject?.property_type} Blueprint
                    </span>
                  </h2>
                  <p className="text-xs text-white/50 mt-0.5">
                    Unified multi-room layout connecting all {readyRooms.length} captured room{readyRooms.length !== 1 ? "s" : ""} ({bhkStatus.summary})
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2.5">
                {floorplanSvg && (
                  <button
                    type="button"
                    onClick={handleDownloadSvg}
                    className="flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-medium text-white/80 transition-colors hover:bg-white/10 hover:text-white"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download SVG
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setShowCompletionModal(true)}
                  className="flex items-center gap-1.5 rounded-lg bg-[#B9975B] px-4 py-2 text-xs font-semibold text-black transition-opacity hover:opacity-90 shadow-md shadow-[#B9975B]/10"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  {floorplanSvg ? "Regenerate Floorplan" : "Generate Flat Floorplan"}
                </button>
              </div>
            </div>

            {/* Floorplan Interactive Canvas */}
            <div className="relative aspect-[16/10] sm:aspect-[21/10] w-full overflow-hidden rounded-xl border border-white/10 bg-black/60 shadow-inner flex items-center justify-center p-2">
              {floorplanSvg ? (
                <div
                  className="h-full w-full flex items-center justify-center [&_svg]:max-h-full [&_svg]:max-w-full [&_svg]:object-contain select-none"
                  dangerouslySetInnerHTML={{ __html: floorplanSvg }}
                />
              ) : (
                <div className="flex flex-col items-center justify-center gap-3 text-center p-6">
                  <Compass className="h-8 w-8 text-[#B9975B]/50 animate-pulse" />
                  <p className="text-sm text-white/70 font-medium">Whole-flat floorplan ready to be generated</p>
                  <p className="text-xs text-white/40 max-w-sm">
                    All {readyRooms.length} rooms are captured. Click below to compile the complete flat layout with dimensions and Google Street View navigation.
                  </p>
                  <button
                    type="button"
                    onClick={() => setShowCompletionModal(true)}
                    className="mt-2 flex items-center gap-2 rounded-lg bg-white px-4 py-2 text-xs font-semibold text-black hover:opacity-90 transition-opacity"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    Generate Whole-Flat Floorplan
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Rooms section */}
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-sm font-medium text-white/60">
            Room Tours ({rooms.length})
          </h2>
          {FLOORPLANS_ENABLED && readyRooms.length > 0 && !floorplanSvg && (
            <button
              type="button"
              onClick={() => setShowCompletionModal(true)}
              className="text-xs text-[#B9975B] hover:underline"
            >
              Generate Whole-Flat Floorplan ({readyRooms.length} ready)
            </button>
          )}
        </div>

        {/* Empty state */}
        {rooms.length === 0 && (
          <div className="rounded-xl border border-dashed border-white/15 px-6 py-16 text-center">
            <ImageOff className="mx-auto h-7 w-7 text-white/30" />
            <p className="mt-3 text-sm text-white/50">
              No rooms yet. Start by capturing your first 360° room tour.
            </p>
            <Link
              href={`/admin/projects/${propertyProjectId}/rooms/new`}
              className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-white px-5 py-2.5 text-sm font-medium text-black transition-opacity hover:opacity-90"
            >
              <Plus className="h-4 w-4" />
              Capture Room
            </Link>
          </div>
        )}

        {/* Room cards grid */}
        {rooms.length > 0 && (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {rooms.map((room) => {
              const hotspotCount = Array.isArray(room.hotspots)
                ? room.hotspots.length
                : 0;

              return (
                <div
                  key={room.id}
                  className="group relative overflow-hidden rounded-xl border border-white/10 bg-white/[0.02] transition duration-300 hover:border-white/20"
                >
                  {/* Thumbnail */}
                  <div className="relative aspect-[2/1] overflow-hidden bg-neutral-900">
                    {needsReview(room) && (
                      <span className="absolute left-2 top-2 z-10 flex items-center gap-1 rounded-full bg-black/70 px-2 py-1 text-[10px] font-medium text-amber-400">
                        <AlertTriangle className="h-3 w-3" />
                        Needs review
                      </span>
                    )}
                    {isStitched(room) && (room.thumbnail_url || room.panorama_url) ? (
                      <img
                        src={room.thumbnail_url || room.panorama_url}
                        alt={room.title}
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                      />
                    ) : (
                      <div className="flex h-full w-full flex-col items-center justify-center bg-neutral-900 text-white/40">
                        {room.status === "failed" ? (
                          <div className="flex flex-col items-center justify-center gap-2">
                            <AlertTriangle className="h-5 w-5 text-amber-400" />
                            <span className="text-xs">Stitching failed</span>
                          </div>
                        ) : (
                          (() => {
                            const radius = 24;
                            const stroke = 3;
                            const normalizedRadius = radius - stroke * 2;
                            const circumference = normalizedRadius * 2 * Math.PI;
                            const progressPercent = room.progress || 0;
                            const strokeDashoffset = circumference - (progressPercent / 100) * circumference;

                            return (
                              <div className="flex h-full w-full flex-col items-center justify-center gap-3 p-4">
                                <div className="relative flex items-center justify-center">
                                  {/* SVG Ring */}
                                  <svg height={radius * 2} width={radius * 2} className="rotate-[-90deg]">
                                    <circle
                                      stroke="rgba(255, 255, 255, 0.08)"
                                      fill="transparent"
                                      strokeWidth={stroke}
                                      r={normalizedRadius}
                                      cx={radius}
                                      cy={radius}
                                    />
                                    <circle
                                      stroke="#B9975B"
                                      fill="transparent"
                                      strokeWidth={stroke}
                                      strokeDasharray={circumference + ' ' + circumference}
                                      style={{ strokeDashoffset }}
                                      strokeLinecap="round"
                                      r={normalizedRadius}
                                      cx={radius}
                                      cy={radius}
                                      className="transition-all duration-300 ease-out"
                                    />
                                  </svg>
                                  {/* Percentage Center Text */}
                                  <span className="absolute text-[10px] font-semibold text-white/90">
                                    {progressPercent}%
                                  </span>
                                </div>
                                <div className="text-center">
                                  <span className="text-xs font-light text-[#B9975B] tracking-wide uppercase block">
                                    Stitching room
                                  </span>
                                  <span className="text-[9px] text-white/30 tracking-wider uppercase block mt-0.5">
                                    {progressPercent < 30
                                      ? "Downloading frames"
                                      : progressPercent < 85
                                        ? "Analyzing photos"
                                        : "Generating tour"}
                                  </span>
                                </div>
                              </div>
                            );
                          })()
                        )}
                      </div>
                    )}
                  </div>

                  {/* Card body */}
                  <div className="p-4">
                    <h3 className="truncate text-sm font-medium text-white">
                      {room.title}
                    </h3>
                    <p className="mt-1 truncate text-xs text-white/40">
                      {[room.style_category, room.location]
                        .filter(Boolean)
                        .join(" · ") || "—"}
                    </p>
                    <p className="mt-1 text-xs text-white/30">
                      {needsReview(room)
                        ? "Some photos may be misaligned. Check the panorama."
                        : room.status === "ready"
                        ? `${hotspotCount} hotspot${hotspotCount === 1 ? "" : "s"}`
                        : room.status === "failed"
                          ? room.error_message || "Stitching failed"
                          : "Waiting on the stitching worker"}
                    </p>

                    <div className="mt-4 flex items-center justify-between">
                      <div className="flex items-center gap-4">
                        {isStitched(room) ? (
                          <>
                            <Link
                              href={`/admin/projects/${room.id}/edit`}
                              className="flex items-center gap-1.5 text-xs text-white/70 transition-colors hover:text-white"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                              Edit hotspots
                            </Link>
                            <button
                              type="button"
                              onClick={() => {
                                if (confirm("Are you sure you want to restitch this room using the existing frames? The room will be temporarily unavailable.")) {
                                  handleRetryStitch(room.id);
                                }
                              }}
                              className="flex items-center gap-1.5 text-xs text-white/70 transition-colors hover:text-white"
                              title="Restitch Panorama with existing photos"
                            >
                              <RefreshCw className="h-3.5 w-3.5" />
                              Restitch
                            </button>
                            <a
                              href={`/projects/${room.id}`}
                              target="_blank"
                              rel="noreferrer"
                              className="flex items-center gap-1.5 text-xs text-white/70 transition-colors hover:text-white"
                            >
                              {needsReview(room) ? "Preview" : "View live"}{" "}
                              <ExternalLink className="h-3.5 w-3.5" />
                            </a>
                          </>
                        ) : room.status === "failed" ? (
                          <button
                            type="button"
                            onClick={() => handleRetryStitch(room.id)}
                            className="flex items-center gap-1.5 rounded bg-white/10 px-2 py-1 text-xs text-white hover:bg-white/20"
                          >
                            Retry Stitch
                          </button>
                        ) : (
                          <span className="text-xs text-white/30">
                            Processing…
                          </span>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => setDeleteTarget(room)}
                        className="flex items-center gap-1 rounded p-1 text-red-500/70 transition-colors hover:bg-red-950/20 hover:text-red-500"
                        title="Delete Room"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* ── Completion & Floorplan Confirmation Modal ────────────── */}
      {showCompletionModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 px-4 backdrop-blur-md">
          <div className="w-full max-w-lg rounded-2xl border border-white/15 bg-[#121110] p-6 shadow-2xl">
            <div className="flex items-center gap-3 border-b border-white/10 pb-4">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#B9975B]/15 text-[#B9975B]">
                <Sparkles className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-semibold text-white">
                  Generate Whole-Flat Architectural Floorplan
                </h3>
                <p className="text-xs text-white/50">
                  {propertyProject?.name} ({propertyProject?.property_type})
                </p>
              </div>
            </div>

            <div className="py-5 space-y-4">
              <p className="text-sm text-white/80 leading-relaxed">
                Are all rooms completed for this {propertyProject?.property_type || "flat"}? We will compile all captured rooms into a single architectural layout with room dimensions and Google Street View navigation.
              </p>

              {/* BHK Typology Progress Box */}
              <div className="flex items-center justify-between rounded-xl border border-[#B9975B]/20 bg-[#B9975B]/5 p-3 text-xs text-[#B9975B]">
                <div>
                  <span className="font-semibold block">{propertyProject?.property_type} Typology Breakdown:</span>
                  <span className="text-white/70 text-[11px]">
                    Captured: {bhkStatus.bedroomsCount} Bedroom(s), {bhkStatus.hallsCount} Hall, {bhkStatus.kitchensCount} Kitchen
                    {bhkStatus.bathsCount > 0 ? `, ${bhkStatus.bathsCount} Bath` : ""}
                    {bhkStatus.balconiesCount > 0 ? `, ${bhkStatus.balconiesCount} Balcony` : ""}
                  </span>
                </div>
                <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${bhkStatus.isBhkComplete ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/30" : "bg-amber-500/20 text-amber-300 border border-amber-500/30"}`}>
                  {bhkStatus.isBhkComplete ? "Complete" : "In Progress"}
                </span>
              </div>

              {/* Captured Rooms Summary List */}
              <div className="rounded-xl border border-white/10 bg-black/40 p-3.5 space-y-2">
                <p className="text-[11px] uppercase tracking-wider font-medium text-white/50">
                  Ready Rooms ({readyRooms.length})
                </p>
                <div className="divide-y divide-white/5 max-h-48 overflow-y-auto">
                  {readyRooms.map((r, i) => {
                    const dims = r.floorplan_dimensions || r.metadata?.floorplan_dimensions;
                    const dimsStr = dims?.width && dims?.length ? `${dims.width}' × ${dims.length}' (~${dims.area_sqft || Math.round(dims.width * dims.length)} sq ft)` : "Standard spatial footprint";

                    return (
                      <div key={r.id} className="flex items-center justify-between py-2 text-xs">
                        <span className="font-medium text-white flex items-center gap-2">
                          <span className="flex h-4 w-4 items-center justify-center rounded-full bg-[#B9975B]/20 text-[9px] font-bold text-[#B9975B]">
                            {i + 1}
                          </span>
                          {r.title}
                        </span>
                        <span className="text-white/40">{dimsStr}</span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {rooms.length > readyRooms.length && (
                <div className="flex items-center gap-2 rounded-lg border border-amber-500/20 bg-amber-950/30 p-2.5 text-xs text-amber-300">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>
                    {rooms.length - readyRooms.length} room(s) are still stitching or failed and will be excluded.
                  </span>
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-3 border-t border-white/10 pt-4">
              <button
                type="button"
                onClick={() => setShowCompletionModal(false)}
                disabled={generatingFloorplan}
                className="rounded-lg border border-white/15 px-4 py-2 text-xs font-medium text-white/70 hover:bg-white/5 hover:text-white transition-colors"
              >
                Not yet, capture more
              </button>

              <button
                type="button"
                onClick={handleGenerateFloorplan}
                disabled={generatingFloorplan}
                className="flex items-center gap-2 rounded-lg bg-[#B9975B] px-5 py-2 text-xs font-semibold text-black hover:opacity-90 transition-opacity disabled:opacity-50"
              >
                {generatingFloorplan ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Generating Floorplan…
                  </>
                ) : (
                  <>
                    <Sparkles className="h-3.5 w-3.5" />
                    Yes, Generate Floorplan
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Room Modal */}
      <ConfirmModal
        open={!!deleteTarget}
        title="Delete Room"
        message={
          deleteTarget
            ? `Are you sure you want to delete "${deleteTarget.title}"? The panorama and all hotspots will be permanently removed.`
            : ""
        }
        confirmLabel="Delete Room"
        cancelLabel="Keep it"
        variant="danger"
        loading={deleting}
        onConfirm={handleDeleteRoom}
        onCancel={() => !deleting && setDeleteTarget(null)}
      />
    </div>
  );
}
