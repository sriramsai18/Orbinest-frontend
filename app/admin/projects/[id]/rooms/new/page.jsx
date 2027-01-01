"use client";

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useParams, useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  ExternalLink,
  Loader2,
  Trash2,
  RefreshCw,
} from "lucide-react";
import { createClient, signPanoramaUrl } from "@/lib/supabase/client";
import Admin360Editor from "@/components/Admin360Editor";
import GuidedCaptureViewer from "@/components/GuidedCaptureViewer";
import { cn } from "@/lib/utils";
import { BHK_CONFIGS } from "@/lib/floorplanComposer";
import { isStitched, needsReview } from "@/lib/roomStatus";

const STYLE_OPTIONS = [
  "Modern",
  "Minimalist",
  "Scandinavian",
  "Industrial",
  "Bohemian",
  "Classic",
  "Contemporary",
  "Coastal",
];

const POLL_INTERVAL_MS = 3000;

export default function NewRoomPage() {
  const { id: propertyProjectId } = useParams();
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);

  const [propertyProject, setPropertyProject] = useState(null);
  const [ppLoading, setPpLoading] = useState(true);

  const [title, setTitle] = useState("");
  const [styleCategory, setStyleCategory] = useState(STYLE_OPTIONS[0]);

  const [phase, setPhase] = useState("form"); // form | creating | capturing | processing | editing | failed
  const [errorMessage, setErrorMessage] = useState(null);
  const [room, setRoom] = useState(null);

  const pollRef = useRef(null);

  // Fetch parent project info
  useEffect(() => {
    async function fetchParent() {
      const { data: pp } = await supabase
        .from("property_projects")
        .select("*")
        .eq("id", propertyProjectId)
        .single();

      setPropertyProject(pp);
      setPpLoading(false);
    }
    fetchParent();
  }, [supabase, propertyProjectId]);

  async function handleCreateRoom(e) {
    e.preventDefault();
    setErrorMessage(null);

    if (!title.trim()) {
      setErrorMessage("Give the room a title.");
      return;
    }

    setPhase("creating");
    const { data: inserted, error: insertError } = await supabase
      .from("projects")
      .insert({
        title: title.trim(),
        location: propertyProject?.location || null,
        style_category: styleCategory,
        // "capturing" — not "processing". The room is only "processing"
        // once the stitching worker has actually been triggered. Using
        // "processing" here creates a misleading stuck state if the
        // upload or trigger fails before the worker runs.
        status: "capturing",
        property_project_id: propertyProjectId,
      })
      .select()
      .single();

    if (insertError) {
      setErrorMessage(insertError.message);
      setPhase("form");
      return;
    }

    setRoom(inserted);
    setPhase("capturing");
  }

  const handleCancelCapture = useCallback(async () => {
    if (room) {
      // We should ideally cleanup frames here too if upload started, but since they hit cancel, they probably didn't finish upload.
      // We'll leave as simple delete for now, dashboard handles full cleanup.
      await supabase.from("projects").delete().eq("id", room.id);
    }
    setRoom(null);
    setPhase("form");
  }, [room, supabase]);

  const handleRetryStitch = useCallback(async () => {
    if (!room) return;
    try {
      const response = await fetch(`/api/projects/${room.id}/retry-stitch`, {
        method: "POST",
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error || "Retry failed");
      }
      setPhase("processing");
    } catch (err) {
      alert(`Error retrying stitch: ${err.message || err}`);
    }
  }, [room]);

  const handleRetakeDelete = useCallback(async () => {
    if (!room) return;
    try {
      // 1. Delete panorama
      if (room.panorama_url) {
        const match = room.panorama_url.match(/panoramas\/(.+)$/);
        if (match && match[1]) {
          await supabase.storage.from("panoramas").remove([match[1]]);
        }
      }

      // 2. Delete raw frames
      const { data: captures } = await supabase.from("captures").select("id").eq("project_id", room.id);
      if (captures && captures.length > 0) {
        for (const cap of captures) {
          const { data: files } = await supabase.storage.from("raw-captures").list(cap.id);
          if (files && files.length > 0) {
            await supabase.storage.from("raw-captures").remove(files.map(f => `${cap.id}/${f.name}`));
          }
        }
      }

      // 3. Delete room
      await supabase.from("projects").delete().eq("id", room.id);

      // 4. Reset to form to allow recapturing from scratch
      setRoom(null);
      setPhase("form");
      setTitle(""); // Reset title so they can start fresh
    } catch (err) {
      alert(`Error deleting room: ${err.message || err}`);
    }
  }, [room, supabase]);

  const handleSubmitted = useCallback((result) => {
    if (result?.success) {
      setPhase("processing");
    }
  }, []);

  // Poll for worker finishing stitching
  useEffect(() => {
    if (phase !== "processing" || !room) return undefined;

    async function poll() {
      const { data, error } = await supabase
        .from("projects")
        .select("*")
        .eq("id", room.id)
        .single();

      if (error) return;

      if (isStitched(data)) {
        // Sign the panorama URL before passing it to the 360° editor.
        // The `panoramas` bucket may be private, in which case the raw
        // public URL returns HTTP 403 and TextureLoader fails with an
        // empty error object.
        if (data.panorama_url) {
          data.panorama_url = await signPanoramaUrl(supabase, data.panorama_url);
        }
        setRoom(data);
        setPhase("editing");
      } else if (data.status === "failed") {
        setRoom(data);
        setPhase("failed");
      }
    }

    poll();
    pollRef.current = setInterval(poll, POLL_INTERVAL_MS);
    return () => clearInterval(pollRef.current);
  }, [phase, room, supabase]);

  // ---- Loading parent ----
  if (ppLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-black text-white/40">
        <Loader2 className="h-6 w-6 animate-spin" />
      </div>
    );
  }

  // ---- Capturing ----
  if (phase === "capturing" && room) {
    return (
      <div className="h-screen w-full bg-black">
        <GuidedCaptureViewer
          projectId={room.id}
          onCancel={handleCancelCapture}
          onSubmitted={handleSubmitted}
        />
      </div>
    );
  }

  // ---- Processing ----
  if (phase === "processing" && room) {
    return (
      <div className="flex h-screen w-full flex-col items-center justify-center gap-4 bg-black px-6 text-center text-white">
        <Loader2 className="h-6 w-6 animate-spin text-white/70" />
        <div>
          <p className="text-sm text-white/80">Stitching {room.title}…</p>
          <p className="mt-1 max-w-xs text-xs text-white/40">
            This usually takes a minute or two. You can close this tab — the
            room will show up as "Processing" on the dashboard until
            it's ready.
          </p>
        </div>
      </div>
    );
  }

  // ---- Failed ----
  if (phase === "failed" && room) {
    return (
      <div className="flex h-screen w-full flex-col items-center justify-center gap-4 bg-black px-6 text-center text-white">
        <AlertTriangle className="h-6 w-6 text-amber-400" />
        <div>
          <p className="text-sm text-white/80">
            Stitching failed for {room.title}
          </p>
          {room.error_message && (
            <p className="mt-1 max-w-sm text-xs text-white/40">
              {room.error_message}
            </p>
          )}
        </div>
        <div className="flex flex-col gap-3 mt-4">
          <button
            type="button"
            onClick={handleRetryStitch}
            className="flex items-center justify-center gap-2 rounded-md bg-white px-5 py-2.5 text-sm font-medium text-black transition-opacity hover:opacity-90"
          >
            <RefreshCw className="h-4 w-4" />
            Retry Stitch (Use Previous Images)
          </button>

          <button
            type="button"
            onClick={handleRetakeDelete}
            className="flex items-center justify-center gap-2 rounded-md border border-red-500/50 bg-red-950/20 px-5 py-2.5 text-sm font-medium text-red-400 transition-colors hover:bg-red-950/40"
          >
            <Trash2 className="h-4 w-4" />
            Delete & Retake
          </button>

          <button
            type="button"
            onClick={() =>
              router.push(`/admin/projects/${propertyProjectId}`)
            }
            className="mt-2 text-xs text-white/50 hover:text-white transition-colors"
          >
            Back to project
          </button>
        </div>
      </div>
    );
  }

  // ---- Editing ----
  if (phase === "editing" && room) {
    return (
      <div className="flex h-screen w-full flex-col bg-black">
        <header className="flex shrink-0 items-center justify-between border-b border-white/10 px-6 py-4">
          <div>
            <p className="text-xs uppercase tracking-wide text-white/40">
              Room saved
              {propertyProject && ` · ${propertyProject.name}`}
            </p>
            <h1 className="text-lg font-medium text-white">{room.title}</h1>
            {needsReview(room) && (
              <p className="mt-1 flex items-center gap-1.5 text-xs text-amber-400">
                <AlertTriangle className="h-3.5 w-3.5" />
                Needs review: some photos may be misaligned.
              </p>
            )}
          </div>
          <div className="flex items-center gap-3">
            <a
              href={`/projects/${room.id}`}
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-1.5 text-sm text-white/60 transition-colors hover:text-white"
            >
              {needsReview(room) ? "Preview" : "View live"}{" "}
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
            <button
              type="button"
              onClick={() =>
                router.push(`/admin/projects/${propertyProjectId}`)
              }
              className="rounded-md bg-white px-4 py-2 text-sm font-medium text-black transition-opacity hover:opacity-90"
            >
              Done
            </button>
          </div>
        </header>
        <div className="relative flex-1">
          <Admin360Editor
            projectId={room.id}
            panoramaUrl={room.panorama_url}
            initialHotspots={room.hotspots || []}
          />
        </div>
      </div>
    );
  }

  // ---- Form ----
  return (
    <div className="min-h-screen bg-black text-white">
      <div className="mx-auto flex min-h-screen max-w-2xl flex-col justify-center px-6 py-16">
        {/* Back link */}
        <button
          type="button"
          onClick={() =>
            router.push(`/admin/projects/${propertyProjectId}`)
          }
          className="mb-8 flex items-center gap-1.5 text-xs text-white/40 transition-colors hover:text-white/70"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to {propertyProject?.name || "Project"}
        </button>

        <div className="mb-8">
          <p className="text-xs uppercase tracking-[0.2em] text-white/40">
            {propertyProject?.name || "Project"} — Add Room
          </p>
          <h1 className="mt-1 text-2xl font-medium text-white">
            Add a new 360° room
          </h1>
          <p className="mt-2 text-sm text-white/50">
            Name the room, then capture it with your phone — we'll guide
            you to every corner and stitch it into a full 360° tour
            automatically.
          </p>
        </div>

        <form onSubmit={handleCreateRoom} className="space-y-6">
          {/* Room title */}
          <div>
            <label
              htmlFor="title"
              className="mb-1.5 block text-xs uppercase tracking-wide text-white/50"
            >
              Room title
            </label>
            <input
              id="title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Living Room, Master Bedroom, Kitchen"
              disabled={phase === "creating"}
              className="w-full rounded-lg border border-white/15 bg-black/40 px-4 py-3 text-sm text-white placeholder:text-white/30 focus:border-white/40 focus:outline-none disabled:opacity-50"
            />

            {/* BHK Suggestion Chips */}
            {propertyProject?.property_type && BHK_CONFIGS[propertyProject.property_type]?.roomSuggestions && (
              <div className="mt-2.5">
                <span className="text-[11px] text-white/40 mb-1.5 block">
                  Quick suggestions for {propertyProject.property_type}:
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {BHK_CONFIGS[propertyProject.property_type].roomSuggestions.map((sug) => (
                    <button
                      key={sug}
                      type="button"
                      onClick={() => setTitle(sug)}
                      className={`rounded-full border px-2.5 py-1 text-[11px] transition-colors ${
                        title === sug
                          ? "border-[#B9975B] bg-[#B9975B]/20 text-[#B9975B] font-medium"
                          : "border-white/10 bg-white/5 text-white/60 hover:bg-white/10 hover:text-white"
                      }`}
                    >
                      + {sug}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Style */}
          <div>
            <label
              htmlFor="style"
              className="mb-1.5 block text-xs uppercase tracking-wide text-white/50"
            >
              Style
            </label>
            <select
              id="style"
              value={styleCategory}
              onChange={(e) => setStyleCategory(e.target.value)}
              disabled={phase === "creating"}
              className="w-full rounded-lg border border-white/15 bg-black/40 px-4 py-3 text-sm text-white focus:border-white/40 focus:outline-none disabled:opacity-50"
            >
              {STYLE_OPTIONS.map((option) => (
                <option
                  key={option}
                  value={option}
                  className="bg-neutral-900"
                >
                  {option}
                </option>
              ))}
            </select>
          </div>

          {/* Error */}
          {errorMessage && (
            <div className="flex items-start gap-2 rounded-lg border border-red-500/30 bg-red-950/30 px-3 py-2.5 text-xs text-red-300">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              {errorMessage}
            </div>
          )}

          {/* Submit */}
          <button
            type="submit"
            disabled={phase === "creating"}
            className={cn(
              "flex w-full items-center justify-center gap-2 rounded-lg bg-white px-4 py-3.5 text-sm font-semibold text-black transition-opacity hover:opacity-90 disabled:opacity-60"
            )}
          >
            {phase === "creating" && (
              <Loader2 className="h-4 w-4 animate-spin" />
            )}
            {phase === "creating"
              ? "Creating room…"
              : "Start guided capture"}
            {phase !== "creating" && <ArrowRight className="h-4 w-4" />}
          </button>
        </form>
      </div>
    </div>
  );
}