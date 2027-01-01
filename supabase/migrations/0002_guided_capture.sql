-- =============================================================================
-- Livnest Interiors — Guided Capture + Server-Side Stitching
-- Migration 0002: captures table, async project status, raw-captures bucket
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. PROJECTS: support an async "processing" state
-- -----------------------------------------------------------------------------
-- Rooms created via guided capture exist before their panorama is ready, so
-- panorama_url must become nullable, and we need a status to drive the UI.
alter table public.projects
  alter column panorama_url drop not null;

alter table public.projects
  add column if not exists status text not null default 'ready';

alter table public.projects
  drop constraint if exists projects_status_check;
alter table public.projects
  add constraint projects_status_check
  check (status in ('processing', 'ready', 'failed'));

alter table public.projects
  add column if not exists error_message text;

-- A 'ready' project must have a panorama; a non-ready one may not yet.
alter table public.projects
  drop constraint if exists projects_ready_has_panorama;
alter table public.projects
  add constraint projects_ready_has_panorama
  check (status != 'ready' or panorama_url is not null);

-- -----------------------------------------------------------------------------
-- 2. CAPTURES: one row per guided-capture session
-- -----------------------------------------------------------------------------
create table if not exists public.captures (
  id             uuid primary key default gen_random_uuid(),
  project_id     uuid not null references public.projects (id) on delete cascade,
  user_id        uuid references auth.users (id) on delete cascade,
  status         text not null default 'uploading',
  frame_count    integer not null default 0,
  -- Each element: { "path": "raw-captures/<id>/00.jpg", "index": 0, "pitch": -12.4, "yaw": 87.1 }
  frames         jsonb not null default '[]'::jsonb,
  error_message  text,
  created_at     timestamptz not null default now(),
  completed_at   timestamptz
);

alter table public.captures
  drop constraint if exists captures_status_check;
alter table public.captures
  add constraint captures_status_check
  check (status in ('uploading', 'queued', 'processing', 'complete', 'failed'));

alter table public.captures
  drop constraint if exists captures_frames_is_array;
alter table public.captures
  add constraint captures_frames_is_array
  check (jsonb_typeof(frames) = 'array');

create index if not exists captures_project_id_idx on public.captures (project_id);

alter table public.captures enable row level security;

-- Captures are internal processing state — admin-only, not public.
drop policy if exists "Admins can read captures" on public.captures;
create policy "Admins can read captures"
  on public.captures
  for select
  to authenticated
  using (public.is_admin() OR user_id = auth.uid());

drop policy if exists "Admins can insert captures" on public.captures;
create policy "Admins can insert captures"
  on public.captures
  for insert
  to authenticated
  with check (public.is_admin() OR user_id = auth.uid());

drop policy if exists "Admins can update captures" on public.captures;
create policy "Admins can update captures"
  on public.captures
  for update
  to authenticated
  using (public.is_admin() OR user_id = auth.uid())
  with check (public.is_admin() OR user_id = auth.uid());

-- Note: the Python stitching worker uses the Supabase *service role* key,
-- which bypasses RLS entirely — it does not rely on the policies above.

-- -----------------------------------------------------------------------------
-- 3. STORAGE BUCKET FOR RAW CAPTURE FRAMES (private — not the public bucket)
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('raw-captures', 'raw-captures', false, 15728640, array['image/jpeg'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Allow authenticated users to read raw captures
drop policy if exists "Admins can read raw captures" on storage.objects;
create policy "Admins can read raw captures"
  on storage.objects
  for select
  to authenticated
  using (bucket_id = 'raw-captures' and public.is_admin());

-- Allow authenticated users to upload raw captures (server-side API validates admin)
drop policy if exists "Admins can upload raw captures" on storage.objects;
create policy "Admins can upload raw captures"
  on storage.objects
  for insert
  to authenticated
  with check (bucket_id = 'raw-captures');

-- Allow authenticated users to delete raw captures
drop policy if exists "Admins can delete raw captures" on storage.objects;
create policy "Admins can delete raw captures"
  on storage.objects
  for delete
  to authenticated
  using (bucket_id = 'raw-captures' and public.is_admin());

-- Consider a scheduled job (pg_cron, or an external cron hitting a cleanup
-- endpoint) to delete raw-captures objects older than a few days once their
-- capture row is 'complete' — they're only needed for re-processing/debugging.
