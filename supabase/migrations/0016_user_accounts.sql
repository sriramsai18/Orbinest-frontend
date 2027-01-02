-- =============================================================================
-- Orbinest: one login owns its own projects, no organizations
-- Migration 0016
-- =============================================================================
-- BEFORE: a login had to be added to an organization before it could do
-- anything, and projects, rooms and files belonged to the organization.
--
-- AFTER: projects, rooms and captures belong to the login that made them
-- (user_id = auth.uid()). Nobody has to be added to anything.
--
-- WHAT HAPPENS TO EXISTING DATA
--   * No project, room, capture or file is deleted.
--   * A room goes to the person who took its latest photos. A project goes to
--     the owner of its first room. Anything left goes to the oldest login.
--   * Logins that shared an organization no longer see each other's projects.
--   * Visitors see exactly what they saw before: published tours, by link.
--
-- Publish the matching website code at the same time: the older code asks for
-- an organization and would turn everyone away.
-- Safe to run more than once. If anything fails, nothing is changed.
-- =============================================================================
begin;

-- ── 1. An owner for every row ───────────────────────────────────────────────
-- No "on delete cascade": a login that still has projects cannot be deleted by
-- accident together with its tours. Delete the projects first.
alter table public.property_projects add column if not exists user_id uuid references auth.users (id);
alter table public.projects          add column if not exists user_id uuid references auth.users (id);

do $$
declare oldest uuid;
begin
  if to_regclass('public.organization_members') is not null then
    execute 'select u.id from public.organization_members m join auth.users u on u.id = m.user_id
             order by u.created_at, u.id limit 1' into oldest;
  end if;
  if oldest is null then
    select id into oldest from auth.users order by created_at, id limit 1;
  end if;

  update public.projects r set user_id = c.user_id
  from (select distinct on (project_id) project_id, user_id from public.captures
        where user_id in (select id from auth.users)
        order by project_id, created_at desc) c
  where c.project_id = r.id and r.user_id is null;

  update public.property_projects p set user_id = r.user_id
  from (select distinct on (property_project_id) property_project_id, user_id from public.projects
        where user_id is not null and property_project_id is not null
        order by property_project_id, created_at) r
  where r.property_project_id = p.id and p.user_id is null;
  update public.property_projects set user_id = oldest where user_id is null;

  -- A room always has the same owner as its project, and a capture as its room.
  update public.projects r set user_id = p.user_id
  from public.property_projects p
  where p.id = r.property_project_id and r.user_id is distinct from p.user_id;
  update public.projects set user_id = oldest where user_id is null;
  update public.captures c set user_id = r.user_id
  from public.projects r
  where r.id = c.project_id and c.user_id is distinct from r.user_id;
end $$;

-- New rows belong to whoever is signed in, so the website never sends an owner.
alter table public.property_projects alter column user_id set default auth.uid(), alter column user_id set not null;
alter table public.projects          alter column user_id set default auth.uid(), alter column user_id set not null;
alter table public.captures          alter column user_id set default auth.uid(), alter column user_id set not null;

create index if not exists property_projects_user_created_idx on public.property_projects (user_id, created_at desc);
create index if not exists projects_user_idx on public.projects (user_id);

-- ── 2. Who can do what ──────────────────────────────────────────────────────
do $$
declare p record;
begin
  for p in select policyname, tablename from pg_policies
           where schemaname = 'public' and tablename in ('property_projects', 'projects', 'captures')
  loop
    execute format('drop policy %I on public.%I', p.policyname, p.tablename);
  end loop;
end $$;

create policy "Owners manage their projects" on public.property_projects
  for all to authenticated
  using      (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- A room can only be put inside a project of the same owner.
create policy "Owners manage their rooms" on public.projects
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and (property_project_id is null or exists (
      select 1 from public.property_projects pp
      where pp.id = property_project_id and pp.user_id = (select auth.uid())))
  );

-- Captures: owners add and read them. Only the stitching worker (service role)
-- changes them afterwards.
create policy "Owners read their captures" on public.captures
  for select to authenticated
  using (user_id = (select auth.uid()));
create policy "Owners add captures to their rooms" on public.captures
  for insert to authenticated
  with check (
    user_id = (select auth.uid()) and panorama_url is null and exists (
      select 1 from public.projects r
      where r.id = project_id and r.user_id = (select auth.uid())));

-- ── 3. Files ────────────────────────────────────────────────────────────────
-- Phone photos are named {capture id}/000.jpg and panoramas {room id}.webp.
-- Each bucket is checked against its own kind of id only.
create or replace function public.owns_tour_file(bucket text, file_name text)
returns boolean language sql stable security definer set search_path = public as $$
  select case bucket
    when 'panoramas' then exists (
      select 1 from public.projects r
      where r.id::text = left(file_name, 36) and r.user_id = auth.uid())
    when 'raw-captures' then exists (
      select 1 from public.captures c
      where c.id::text = left(file_name, 36) and c.user_id = auth.uid())
    else false end;
$$;

drop policy if exists "Members read their tour files"   on storage.objects;
drop policy if exists "Members delete their tour files" on storage.objects;
drop policy if exists "Owners read their tour files"    on storage.objects;
drop policy if exists "Owners delete their tour files"  on storage.objects;
create policy "Owners read their tour files" on storage.objects
  for select to authenticated using (public.owns_tour_file(bucket_id, name));
create policy "Owners delete their tour files" on storage.objects
  for delete to authenticated using (public.owns_tour_file(bucket_id, name));

-- ── 4. What a visitor can see ───────────────────────────────────────────────
-- Takes the id of a project or of a room. Returns null unless the project is
-- published, or the caller owns it (a preview). Never includes client names.
create or replace function public.get_public_tour(tour_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  pp   public.property_projects;
  room public.projects;
  mine boolean;
begin
  select * into pp from public.property_projects where id = tour_id;
  if not found then
    select * into room from public.projects where id = tour_id;
    if not found then return null; end if;
    select * into pp from public.property_projects where id = room.property_project_id;
  end if;

  mine := coalesce(coalesce(pp.user_id, room.user_id) = auth.uid(), false);
  if not mine and not coalesce(pp.is_published, false) then return null; end if;
  if room.id is not null and not mine and room.status <> 'ready' then return null; end if;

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
        and (mine or r.status = 'ready')), '[]'::jsonb));
end $$;

revoke execute on function public.owns_tour_file(text, text) from public, anon;
revoke execute on function public.get_public_tour(uuid)      from public;
grant  execute on function public.owns_tour_file(text, text) to authenticated, service_role;
grant  execute on function public.get_public_tour(uuid)      to anon, authenticated, service_role;

-- ── 5. Remove organizations and the old admin list ──────────────────────────
-- Plain drops, no cascade: if anything still used these, the whole file would
-- stop here and leave the database as it was.
alter table public.property_projects drop column if exists organization_id;
alter table public.projects          drop column if exists organization_id;
drop table if exists public.organization_members;
drop table if exists public.organizations;
drop table if exists public.admin_users;
drop function if exists public.current_org_id();
drop function if exists public.is_admin();

commit;

-- Make the changes visible to the website straight away.
notify pgrst, 'reload schema';
