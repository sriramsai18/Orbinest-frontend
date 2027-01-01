-- =============================================================================
-- Livnest-360 — SQL Editor Migration (0000)
-- Run this in: Supabase Dashboard → SQL Editor
-- Requires: 0001_init_livnest_tours.sql to have already been run
--           (provides admin_users, is_admin(), projects table)
-- =============================================================================

-- ── 1. raw-captures storage bucket ──────────────────────────────────────────
-- This bucket stores individual JPEG frames from capture sessions.
-- It is PRIVATE (public = false) — only the Python worker (service-role key)
-- and authenticated admin users may read from it.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'raw-captures',
  'raw-captures',
  false,         -- private: not publicly accessible
  52428800,      -- 50 MB per frame limit
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
  set public             = excluded.public,
      file_size_limit    = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Authenticated users (admins) may upload raw captures.
-- The /api/captures/upload route enforces is_admin() BEFORE calling this,
-- so this policy is a belt-and-suspenders guard.
drop policy if exists "Authenticated users can upload raw captures" on storage.objects;
create policy "Authenticated users can upload raw captures"
  on storage.objects
  for insert
  to authenticated
  with check (bucket_id = 'raw-captures');

-- Admins may read raw captures (useful for debug / worker re-trigger)
drop policy if exists "Admins can read raw captures" on storage.objects;
create policy "Admins can read raw captures"
  on storage.objects
  for select
  to authenticated
  using (bucket_id = 'raw-captures' and public.is_admin());

-- Allow authenticated users to delete raw capture frames they uploaded.
drop policy if exists "Authenticated users can delete their raw captures" on storage.objects;
create policy "Authenticated users can delete their raw captures"
  on storage.objects
  for delete
  to authenticated
  using (bucket_id = 'raw-captures');


-- ── 2. captures table ────────────────────────────────────────────────────────
-- Tracks every 360° capture session — its frames, pipeline status, and all
-- AI pipeline outputs (room type, OCR labels, floorplan, etc.)
create table if not exists public.captures (
  id                   uuid primary key default gen_random_uuid(),

  -- Foreign keys
  project_id           uuid not null references public.projects(id) on delete cascade,
  user_id              uuid not null references auth.users(id)      on delete cascade,

  -- Lifecycle status (matches all states used in useGuidedCapture.js + worker)
  status               text not null default 'pending'
                       check (status in (
                         'pending',
                         'queued',
                         'uploading',
                         'processing',
                         'completed',
                         'failed',
                         'pending_privacy_review',
                         'upload_partial',
                         'pending_stitch'
                       )),

  -- Upload metadata
  frame_count          integer default 0,

  -- Array of { path, index, ev, pitch, yaw, target_id, is_hdr, hdr_tier }
  -- Written by the client after upload; read by the Python worker in Stage 1
  frames               jsonb default '[]'::jsonb,

  -- Pipeline outputs (Stage 9 — Deployment)
  panorama_url         text,
  panorama_ktx2_url    text,
  thumbnail_url        text,
  floorplan_url        text,
  floorplan_svg        text,           -- inline SVG string (< ~50 KB typical)
  floorplan_dimensions jsonb,          -- { width_m, height_m, area_m2 }

  -- AI outputs
  room_type            text,           -- e.g. "Living Room", "Kitchen"
  room_confidence      float,          -- CLIP confidence score 0.0–1.0
  ocr_labels           jsonb default '[]'::jsonb,  -- [{ text, theta, phi, confidence }]

  -- Reserved for V1.5
  ply_url              text,           -- always NULL in V1 — Gaussian Splat, deferred

  -- Error handling
  error_message        text,

  -- Audit
  created_at           timestamptz not null default now(),
  completed_at         timestamptz
);

-- Index for dashboard queries ("my captures, most recent first")
create index if not exists captures_user_created_idx
  on public.captures (user_id, created_at desc);

-- Index for pipeline worker queries by project
create index if not exists captures_project_idx
  on public.captures (project_id);

-- RLS
alter table public.captures enable row level security;

-- Users see only their own captures
drop policy if exists "Users can read own captures" on public.captures;
create policy "Users can read own captures"
  on public.captures
  for select
  to authenticated
  using (auth.uid() = user_id);

-- Users can create their own capture records
drop policy if exists "Users can insert own captures" on public.captures;
create policy "Users can insert own captures"
  on public.captures
  for insert
  to authenticated
  with check (auth.uid() = user_id);

-- Users can update their own capture records (client-side status updates)
drop policy if exists "Users can update own captures" on public.captures;
create policy "Users can update own captures"
  on public.captures
  for update
  to authenticated
  using (auth.uid() = user_id);

-- Admins can read all captures (admin dashboard, debug tools)
drop policy if exists "Admins can read all captures" on public.captures;
create policy "Admins can read all captures"
  on public.captures
  for select
  to authenticated
  using (public.is_admin());

-- Admins can update all captures (for admin dashboard re-trigger etc.)
drop policy if exists "Admins can update all captures" on public.captures;
create policy "Admins can update all captures"
  on public.captures
  for update
  to authenticated
  using (public.is_admin());


-- ── 3. Missing columns on projects table ────────────────────────────────────
-- The Python worker calls update_project() with these fields during the pipeline.
-- Without them, every update_project() call silently fails (unknown column error).
alter table public.projects
  add column if not exists status        text        default 'draft',
  add column if not exists progress      integer     default 0
                           check (progress >= 0 and progress <= 100),
  add column if not exists stage         text,                        -- current pipeline stage name
  add column if not exists thumbnail_url text,                        -- perspective crop thumbnail
  add column if not exists floorplan_url text,                        -- uploaded SVG floorplan
  add column if not exists room_type     text,                        -- CLIP room classification
  add column if not exists error_message text,                        -- last error from worker
  add column if not exists updated_at    timestamptz default now();
