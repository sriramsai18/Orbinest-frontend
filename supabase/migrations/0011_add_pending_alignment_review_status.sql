-- Migration 0011: Add 'pending_alignment_review' status to projects and captures

-- Update projects.status constraint
ALTER TABLE public.projects
  DROP CONSTRAINT IF EXISTS projects_status_check;

ALTER TABLE public.projects
  ADD CONSTRAINT projects_status_check
  CHECK (status IN ('processing', 'ready', 'failed', 'pending_alignment_review'));

-- Update projects_ready_has_panorama to also apply to pending_alignment_review
-- If it's ready OR pending_alignment_review, it must have a panorama
ALTER TABLE public.projects
  DROP CONSTRAINT IF EXISTS projects_ready_has_panorama;

ALTER TABLE public.projects
  ADD CONSTRAINT projects_ready_has_panorama
  CHECK (status NOT IN ('ready', 'pending_alignment_review') OR panorama_url IS NOT NULL);

-- Update captures.status constraint
ALTER TABLE public.captures
  DROP CONSTRAINT IF EXISTS captures_status_check;

ALTER TABLE public.captures
  ADD CONSTRAINT captures_status_check
  CHECK (status IN ('uploading', 'queued', 'processing', 'complete', 'failed', 'pending_alignment_review'));
