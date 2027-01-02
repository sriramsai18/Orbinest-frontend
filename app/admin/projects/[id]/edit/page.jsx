import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ExternalLink } from "lucide-react";
import { createClient, getSignedUrlIfPrivate } from "@/lib/supabase/server";
import StatusDot from "@/components/ui/StatusDot";
import MaterialEditor from "@/components/MaterialEditor";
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

  return (
    <div className="flex h-[100svh] w-full flex-col bg-obsidian text-sm text-alabaster">
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-x-6 gap-y-1 border-b border-alabaster/10 pb-2" style={{ paddingInline: "var(--safe-left) var(--safe-right)", paddingTop: "max(0.5rem, env(safe-area-inset-top))" }}>
        <div className="flex min-w-0 items-center gap-2">
          <Link href={backUrl} aria-label="Back to the project" className="btn btn-text -ml-2"><ArrowLeft /></Link>
          <h1 className="text-lg font-medium leading-snug">{project.title}</h1>
        </div>
        <div className="flex flex-wrap items-center gap-1">
          {project.can_restitch !== false && <RestitchButton projectId={project.id} backUrl={backUrl} />}
          <a href={`/projects/${project.id}`} target="_blank" rel="noreferrer" className="btn btn-quiet"><ExternalLink />Open 3D Tour</a>
        </div>
      </header>
      <div className="relative flex-1">
        <StatusDot ready={project.status === "ready"} label="Look around before you publish" className="pointer-events-none absolute z-20" style={{ right: "var(--safe-right)", bottom: "var(--safe-bottom)" }} />
        <MaterialEditor projectId={project.id} panoramaUrl={project.panorama_url} previewUrl={project.thumbnail_url} initialHotspots={project.hotspots || []} />
      </div>
    </div>
  );
}
