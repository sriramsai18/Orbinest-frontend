-- =============================================================================
-- Orbinest — separate organizations, private drafts, published tours
-- Migration 0013
-- =============================================================================
-- BEFORE: every dashboard user was an admin of everything, and anyone on the
-- internet could list every project, including client names and drafts.
--
-- AFTER:
--   * Each dashboard user belongs to one organization and sees only its data.
--   * Visitors cannot read the tables. They can open one tour at a time, by its
--     link, through get_public_tour(), and only after it has been published.
--   * Client names are never part of a public tour.
--
-- WHAT HAPPENS TO EXISTING DATA
--   * All existing projects and all existing admins move into one organization
--     called "Orbinest". Nothing is deleted.
--   * Every project starts UNPUBLISHED, so old public links stop working until
--     you press "Publish" on the project page.
--
-- Run this in Supabase Dashboard → SQL Editor BEFORE deploying the matching
-- code. Safe to run more than once. If anything fails, nothing is changed.
-- =============================================================================
begin;

-- ── 1. Organizations and their members ──────────────────────────────────────
create table if not exists public.organizations (
  id         uuid primary key default gen_random_uuid(),
  name       text not null,
  created_at timestamptz not null default now()
);

-- user_id is the primary key: one person belongs to one organization.
create table if not exists public.organization_members (
  user_id         uuid primary key references auth.users (id) on delete cascade,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  created_at      timestamptz not null default now()
);
create index if not exists organization_members_org_idx
  on public.organization_members (organization_id);

alter table public.organizations        enable row level security;
alter table public.organization_members enable row level security;

-- The signed-in user's organization, or null. SECURITY DEFINER so that the
-- policies below can call it without recursive row checks.
create or replace function public.current_org_id()
returns uuid language sql stable security definer set search_path = public as $$
  select organization_id from public.organization_members where user_id = auth.uid();
$$;

-- There is deliberately no policy for adding members or organizations from the
-- browser. Do that in the SQL Editor (see README).
drop policy if exists "Members can read their organization" on public.organizations;
create policy "Members can read their organization" on public.organizations
  for select to authenticated using (id = public.current_org_id());
drop policy if exists "Members can read their own membership" on public.organization_members;
create policy "Members can read their own membership" on public.organization_members
  for select to authenticated using (user_id = auth.uid());

-- ── 2. Give every project and room an owner ─────────────────────────────────
alter table public.property_projects
  add column if not exists organization_id uuid references public.organizations (id) on delete cascade,
  add column if not exists is_published    boolean not null default false,
  add column if not exists floorplan_data  jsonb;
alter table public.projects
  add column if not exists organization_id uuid references public.organizations (id) on delete cascade,
  add column if not exists thumbnail_url   text;

-- First run only: move existing admins and rows into one organization.
do $$
declare org uuid;
begin
  if not exists (select 1 from public.organizations) then
    insert into public.organizations (name) values ('Orbinest') returning id into org;
    insert into public.organization_members (user_id, organization_id)
      select id, org from public.admin_users on conflict do nothing;
    update public.property_projects set organization_id = org where organization_id is null;
    update public.projects          set organization_id = org where organization_id is null;
  end if;
end $$;

alter table public.property_projects
  alter column organization_id set default public.current_org_id(),
  alter column organization_id set not null;
alter table public.projects
  alter column organization_id set default public.current_org_id(),
  alter column organization_id set not null;

create index if not exists property_projects_org_idx on public.property_projects (organization_id, created_at desc);
create index if not exists projects_org_idx          on public.projects (organization_id);

-- ── 3. Row rules ────────────────────────────────────────────────────────────
-- Policies add up: one old permissive policy left behind would undo all of
-- this. So remove every policy on these three tables first.
do $$
declare p record;
begin
  for p in select policyname, tablename from pg_policies
           where schemaname = 'public' and tablename in ('property_projects', 'projects', 'captures')
  loop
    execute format('drop policy %I on public.%I', p.policyname, p.tablename);
  end loop;
end $$;

create policy "Members manage their projects" on public.property_projects
  for all to authenticated
  using      (organization_id = public.current_org_id())
  with check (organization_id = public.current_org_id());

-- A room must sit inside a project of the same organization.
create policy "Members manage their rooms" on public.projects
  for all to authenticated
  using (organization_id = public.current_org_id())
  with check (
    organization_id = public.current_org_id()
    and (property_project_id is null or exists (
      select 1 from public.property_projects pp
      where pp.id = property_project_id and pp.organization_id = public.current_org_id()))
  );

-- Captures: members may add and read them. Only the worker (service role)
-- changes them afterwards.
create policy "Members read their captures" on public.captures
  for select to authenticated
  using (exists (select 1 from public.projects r
                 where r.id = project_id and r.organization_id = public.current_org_id()));
create policy "Members add captures to their rooms" on public.captures
  for insert to authenticated
  with check (user_id = auth.uid() and panorama_url is null and exists (
    select 1 from public.projects r
    where r.id = project_id and r.organization_id = public.current_org_id()));

-- ── 4. Files ────────────────────────────────────────────────────────────────
-- Phone photos are named {capture id}/000.jpg and panoramas {room id}.webp.
-- Each bucket is checked against its own kind of id only: room ids are visible
-- in public links, so a capture that reuses one must not unlock its panorama.
create or replace function public.owns_tour_file(bucket text, file_name text)
returns boolean language sql stable security definer set search_path = public as $$
  select case bucket
    when 'panoramas' then exists (
      select 1 from public.projects r
      where r.id::text = left(file_name, 36) and r.organization_id = public.current_org_id())
    when 'raw-captures' then exists (
      select 1 from public.captures c join public.projects r on r.id = c.project_id
      where c.id::text = left(file_name, 36) and r.organization_id = public.current_org_id())
    else false end;
$$;

drop policy if exists "Authenticated users can upload raw captures"       on storage.objects;
drop policy if exists "Authenticated users can delete their raw captures" on storage.objects;
drop policy if exists "Admins can read raw captures"   on storage.objects;
drop policy if exists "Admins can upload raw captures" on storage.objects;
drop policy if exists "Admins can delete raw captures" on storage.objects;
drop policy if exists "Public can view panoramas"      on storage.objects;
drop policy if exists "Admins can upload panoramas"    on storage.objects;
drop policy if exists "Admins can update panoramas"    on storage.objects;
drop policy if exists "Admins can delete panoramas"    on storage.objects;

-- Photos are uploaded only through /api/captures/upload, and panoramas only by
-- the worker, so the browser needs to read and delete, never to write.
-- Finished panoramas still open by their direct link because the bucket is
-- public; without a read policy nobody can list what is inside it.
drop policy if exists "Members read their tour files" on storage.objects;
create policy "Members read their tour files" on storage.objects
  for select to authenticated
  using (public.owns_tour_file(bucket_id, name));
drop policy if exists "Members delete their tour files" on storage.objects;
create policy "Members delete their tour files" on storage.objects
  for delete to authenticated
  using (public.owns_tour_file(bucket_id, name));

-- ── 5. What a visitor can see ───────────────────────────────────────────────
-- Takes the id of a project or of a room. Returns null unless the project is
-- published, or the caller belongs to its organization (a preview).
create or replace function public.get_public_tour(tour_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  pp     public.property_projects;
  room   public.projects;
  member boolean;
begin
  select * into pp from public.property_projects where id = tour_id;
  if not found then
    select * into room from public.projects where id = tour_id;
    if not found then return null; end if;
    select * into pp from public.property_projects where id = room.property_project_id;
  end if;

  member := coalesce(coalesce(pp.organization_id, room.organization_id) = public.current_org_id(), false);
  if not member and not coalesce(pp.is_published, false) then return null; end if;
  if room.id is not null and not member and room.status <> 'ready' then return null; end if;

  return jsonb_build_object(
    'room_id', room.id,
    'is_preview', not coalesce(pp.is_published, false),
    'project', case when pp.id is null then null else jsonb_build_object(
      'id', pp.id, 'name', pp.name, 'property_type', pp.property_type, 'location', pp.location,
      -- The old floorplan generator overwrote this with a guess; skip those.
      'total_area_sqft', case when pp.floorplan_data is null then pp.total_area_sqft end) end,
    'rooms', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', r.id, 'title', r.title, 'location', r.location, 'style_category', r.style_category,
        'status', r.status, 'panorama_url', r.panorama_url, 'thumbnail_url', r.thumbnail_url,
        'hotspots', r.hotspots, 'property_project_id', r.property_project_id, 'created_at', r.created_at)
        order by r.created_at desc)
      from public.projects r
      where (r.property_project_id = pp.id or r.id = room.id)
        and (member or r.status = 'ready')), '[]'::jsonb));
end $$;

revoke execute on function public.current_org_id()      from public, anon;
revoke execute on function public.owns_tour_file(text, text)  from public, anon;
revoke execute on function public.get_public_tour(uuid) from public;
grant  execute on function public.current_org_id()      to authenticated, service_role;
grant  execute on function public.owns_tour_file(text, text)  to authenticated, service_role;
grant  execute on function public.get_public_tour(uuid) to anon, authenticated, service_role;

commit;

-- Make the new function visible to the website straight away.
notify pgrst, 'reload schema';
