import { notFound } from "next/navigation";
import { ArrowLeft, ExternalLink } from "lucide-react";
import { createClient, getSignedUrlIfPrivate } from "@/lib/supabase/server";
import StatusDot from "@/components/ui/StatusDot";
import Go from "@/components/ui/Go";
import MaterialEditor from "@/components/MaterialEditor";
import RestitchButton from "@/components/RestitchButton";

/**
 * Next.js 15 passes route params as a Promise.
 * @param {{ params: Promise<{ id: string }> }} props
 */
export default async function EditProjectHotspotsPage({ params }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) notFound();

  const { data: project, error } = await supabase
    .from("projects").select("*").eq("id", id).eq("user_id", user.id).maybeSingle();
  if (error || !project) notFound();

  if (project.panorama_url) {
    project.panorama_url = await getSignedUrlIfPrivate(project.panorama_url);
  }

  // Determine the back-navigation URL
  const backUrl = project.property_project_id
    ? `/admin/projects/${project.property_project_id}`
    : "/admin/projects";

  return (
    <div className="fixed inset-0 overflow-hidden bg-obsidian text-sm text-alabaster">
      <MaterialEditor projectId={project.id} panoramaUrl={project.panorama_url} previewUrl={project.thumbnail_url} initialHotspots={project.hotspots || []} />
      <header className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-start justify-between gap-3" style={{ padding: "var(--safe-top) var(--safe-right) 0 var(--safe-left)" }}>
        <div className="glass pointer-events-auto flex min-h-[46px] min-w-0 items-center rounded-full pr-5">
          <Go href={backUrl} aria-label="Back to the project" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full hover:text-accent"><ArrowLeft className="h-4 w-4" /></Go>
          <h1 className="truncate text-base font-medium leading-snug">{project.title}</h1>
        </div>
        <div className="glass pointer-events-auto flex min-h-[46px] shrink-0 items-center rounded-full px-1.5">
          {project.can_restitch !== false && <RestitchButton projectId={project.id} backUrl={backUrl} />}
          <a href={`/projects/${project.id}`} target="_blank" rel="noreferrer" className="btn btn-text !px-3 !text-alabaster"><ExternalLink /><span className="max-sm:sr-only">Open 3D Tour</span></a>
        </div>
      </header>
      <StatusDot ready={project.status === "ready"} label="Look around before you publish" className="pointer-events-none absolute z-20" style={{ right: "var(--safe-right)", bottom: "var(--safe-bottom)" }} />
    </div>
  );
}
