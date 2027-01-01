-- =============================================================================
-- Livnest Interiors — 360° Virtual Tour Engine
-- Migration 0003: Property Projects (folder hierarchy for rooms)
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. PROPERTY PROJECTS TABLE (parent folders for rooms)
-- -----------------------------------------------------------------------------
-- Interior companies handle projects like "Villa Sunrise 3BHK" which contain
-- multiple rooms. This table is the parent container; the existing `projects`
-- table (which stores individual panorama rooms) gains a foreign key to it.
create table if not exists public.property_projects (
  id              uuid primary key default gen_random_uuid(),
  name            text not null,
  property_type   text not null default '2BHK',
  client_name     text,
  location        text,
  total_area_sqft integer,
  created_at      timestamptz not null default now()
);

-- Valid property types
alter table public.property_projects
  drop constraint if exists property_projects_type_check;
alter table public.property_projects
  add constraint property_projects_type_check
  check (property_type in (
    'Studio', '1BHK', '2BHK', '3BHK', '4BHK',
    'Villa', 'Penthouse', 'Duplex', 'Office', 'Commercial'
  ));

create index if not exists property_projects_created_at_idx
  on public.property_projects (created_at desc);

alter table public.property_projects enable row level security;

-- Public read access (showcases are public)
drop policy if exists "Public can read property_projects" on public.property_projects;
create policy "Public can read property_projects"
  on public.property_projects
  for select
  to anon, authenticated
  using (true);

-- Admin-only write policies
drop policy if exists "Admins can insert property_projects" on public.property_projects;
create policy "Admins can insert property_projects"
  on public.property_projects
  for insert
  to authenticated
  with check (public.is_admin());

drop policy if exists "Admins can update property_projects" on public.property_projects;
create policy "Admins can update property_projects"
  on public.property_projects
  for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "Admins can delete property_projects" on public.property_projects;
create policy "Admins can delete property_projects"
  on public.property_projects
  for delete
  to authenticated
  using (public.is_admin());

-- -----------------------------------------------------------------------------
-- 2. LINK ROOMS TO PROPERTY PROJECTS
-- -----------------------------------------------------------------------------
-- The existing `projects` table (individual rooms/panoramas) now gets an
-- optional FK to property_projects. Nullable so existing rows keep working.
alter table public.projects
  add column if not exists property_project_id uuid
    references public.property_projects (id) on delete cascade;

create index if not exists projects_property_project_id_idx
  on public.projects (property_project_id);
