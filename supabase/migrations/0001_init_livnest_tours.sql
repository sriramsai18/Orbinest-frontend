-- =============================================================================
-- Livnest Interiors — 360° Virtual Tour Engine
-- Migration 0001: projects table, admin authorization, RLS, storage bucket
-- =============================================================================

-- Required for gen_random_uuid()
create extension if not exists "pgcrypto";

-- -----------------------------------------------------------------------------
-- 1. ADMIN AUTHORIZATION TABLE
-- -----------------------------------------------------------------------------
-- Membership in this table is what makes an authenticated Supabase user an
-- "admin" of Livnest Interiors. Rows must be inserted manually (or via a
-- trusted server-side/service-role script) after a user account is created —
-- there is deliberately no public API to add yourself as an admin.
create table if not exists public.admin_users (
  id         uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.admin_users enable row level security;

-- Admins may see the membership list (needed so policies below can query it
-- from a client context); nobody may write to it from the client.
drop policy if exists "Admins can read admin_users" on public.admin_users;
create policy "Admins can read admin_users"
  on public.admin_users
  for select
  to authenticated
  using (auth.uid() = id);

-- Helper function: returns true if the currently authenticated user is a
-- registered Livnest admin. SECURITY DEFINER lets it read admin_users even
-- though callers don't have direct table access, avoiding recursive RLS.
create or replace function public.is_admin()
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1 from public.admin_users where id = auth.uid()
  );
$$;

grant execute on function public.is_admin() to authenticated;
revoke execute on function public.is_admin() from anon;

-- -----------------------------------------------------------------------------
-- 2. PROJECTS TABLE
-- -----------------------------------------------------------------------------
create table if not exists public.projects (
  id             uuid primary key default gen_random_uuid(),
  title          text not null,
  location       text,
  style_category text,
  panorama_url   text not null,
  hotspots       jsonb not null default '[]'::jsonb,
  created_at     timestamptz not null default now()
);

comment on column public.projects.hotspots is
  'Array of hotspot objects: [{ id, pitch, yaw, title, description, tag }]';

-- Keep query patterns (e.g. "latest projects") fast.
create index if not exists projects_created_at_idx
  on public.projects (created_at desc);

-- Basic shape guard for the hotspots column so malformed writes fail fast.
alter table public.projects
  drop constraint if exists projects_hotspots_is_array;
alter table public.projects
  add constraint projects_hotspots_is_array
  check (jsonb_typeof(hotspots) = 'array');

alter table public.projects enable row level security;

-- Public (anon + authenticated) read access — the showcase is public-facing.
drop policy if exists "Public can read projects" on public.projects;
create policy "Public can read projects"
  on public.projects
  for select
  to anon, authenticated
  using (true);

-- Only registered admins may create projects.
drop policy if exists "Admins can insert projects" on public.projects;
create policy "Admins can insert projects"
  on public.projects
  for insert
  to authenticated
  with check (public.is_admin());

-- Only registered admins may edit projects (e.g. appending hotspots).
drop policy if exists "Admins can update projects" on public.projects;
create policy "Admins can update projects"
  on public.projects
  for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- Only registered admins may delete projects.
drop policy if exists "Admins can delete projects" on public.projects;
create policy "Admins can delete projects"
  on public.projects
  for delete
  to authenticated
  using (public.is_admin());

-- -----------------------------------------------------------------------------
-- 3. STORAGE BUCKET FOR PANORAMAS
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('panoramas', 'panoramas', true, 26214400, array['image/webp', 'image/jpeg', 'image/png'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Public read access to panorama files.
drop policy if exists "Public can view panoramas" on storage.objects;
create policy "Public can view panoramas"
  on storage.objects
  for select
  to anon, authenticated
  using (bucket_id = 'panoramas');

-- Only admins may upload panoramas.
drop policy if exists "Admins can upload panoramas" on storage.objects;
create policy "Admins can upload panoramas"
  on storage.objects
  for insert
  to authenticated
  with check (bucket_id = 'panoramas' and public.is_admin());

-- Only admins may overwrite/replace panoramas.
drop policy if exists "Admins can update panoramas" on storage.objects;
create policy "Admins can update panoramas"
  on storage.objects
  for update
  to authenticated
  using (bucket_id = 'panoramas' and public.is_admin())
  with check (bucket_id = 'panoramas' and public.is_admin());

-- Only admins may delete panoramas.
drop policy if exists "Admins can delete panoramas" on storage.objects;
create policy "Admins can delete panoramas"
  on storage.objects
  for delete
  to authenticated
  using (bucket_id = 'panoramas' and public.is_admin());

-- -----------------------------------------------------------------------------
-- 4. (Optional) Seed the first admin
-- -----------------------------------------------------------------------------
-- After creating a user in Supabase Auth (dashboard, or supabase.auth.signUp
-- via a trusted script), grant them admin access by running:
--
--   insert into public.admin_users (id)
--   values ('00000000-0000-0000-0000-000000000000');
--
-- Replace the UUID with the new user's auth.users.id.
