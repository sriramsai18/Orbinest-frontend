import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ExternalLink } from "lucide-react";
import { createClient, getSignedUrlIfPrivate } from "@/lib/supabase/server";
import Admin360Editor from "@/components/Admin360Editor";
import RestitchButton from "@/components/RestitchButton";

/**
 * Next.js 15 passes route params as a Promise.
 * @param {{ params: Promise<{ id: string }> }} props
 */
export default async function EditProjectHotspotsPage({ params }) {
  const { id } = await params;
  const supabase = await createClient();

  const { data: project, error } = await supabase
    .from("projects")
    .select("*")
    .eq("id", id)
    .single();

  if (error || !project) {
    notFound();
  }

  if (project.panorama_url) {
    project.panorama_url = await getSignedUrlIfPrivate(project.panorama_url);
  }

  // Determine the back-navigation URL
  const backUrl = project.property_project_id
    ? `/admin/projects/${project.property_project_id}`
    : "/admin/projects";

  const backLabel = project.property_project_id
    ? "Back to project"
    : "Back to dashboard";

  return (
    <div className="flex h-screen w-full flex-col bg-black">
      <header className="flex shrink-0 items-center justify-between border-b border-white/10 px-6 py-4">
        <div className="flex items-center gap-4">
          <Link
            href={backUrl}
            className="flex items-center gap-1.5 text-xs text-white/40 transition-colors hover:text-white/70"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            {backLabel}
          </Link>
          <div className="h-4 w-px bg-white/10" />
          <div>
            <p className="text-xs uppercase tracking-wide text-white/40">
              Editing hotspots
            </p>
            <h1 className="text-lg font-medium text-white">{project.title}</h1>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <a
            href={`/projects/${project.id}`}
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-1.5 text-sm text-white/60 transition-colors hover:text-white"
          >
            View live <ExternalLink className="h-3.5 w-3.5" />
          </a>
          <RestitchButton projectId={project.id} />
          <Link
            href={backUrl}
            className="rounded-md bg-white px-4 py-2 text-sm font-medium text-black transition-opacity hover:opacity-90"
          >
            Done
          </Link>
        </div>
      </header>
      <div className="relative flex-1">
        <Admin360Editor
          projectId={project.id}
          panoramaUrl={project.panorama_url}
          initialHotspots={project.hotspots || []}
        />
      </div>
    </div>
  );
}
