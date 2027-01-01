-- =============================================================================
-- Orbinest — clean-up after 0013
-- Migration 0014
-- =============================================================================
-- Nothing here changes who can see what. It removes leftovers, makes the row
-- rules cheaper to check, and un-sticks rooms whose stitch already failed.
-- Safe to run more than once. If anything fails, nothing is changed.
-- =============================================================================
begin;

-- ── 1. Check "who is asking" once per query, not once per row ───────────────
alter policy "Admins can read admin_users" on public.admin_users
  using (id = (select auth.uid()));
alter policy "Members can read their own membership" on public.organization_members
  using (user_id = (select auth.uid()));
alter policy "Members can read their organization" on public.organizations
  using (id = (select public.current_org_id()));

alter policy "Members manage their projects" on public.property_projects
  using      (organization_id = (select public.current_org_id()))
  with check (organization_id = (select public.current_org_id()));
alter policy "Members manage their rooms" on public.projects
  using (organization_id = (select public.current_org_id()))
  with check (
    organization_id = (select public.current_org_id())
    and (property_project_id is null or exists (
      select 1 from public.property_projects pp
      where pp.id = property_project_id and pp.organization_id = (select public.current_org_id())))
  );
alter policy "Members read their captures" on public.captures
  using (exists (select 1 from public.projects r
                 where r.id = project_id and r.organization_id = (select public.current_org_id())));
alter policy "Members add captures to their rooms" on public.captures
  with check (user_id = (select auth.uid()) and panorama_url is null and exists (
    select 1 from public.projects r
    where r.id = project_id and r.organization_id = (select public.current_org_id())));

-- ── 2. is_admin() is no longer used by any rule ─────────────────────────────
-- Visitors never needed it. Signed-in users keep it until the older website
-- code, which still calls it, has been replaced.
revoke execute on function public.is_admin() from public, anon;
grant  execute on function public.is_admin() to authenticated, service_role;

-- ── 3. Indexes that repeat another index ────────────────────────────────────
drop index if exists public.captures_project_idx;             -- same as captures_project_id_idx
drop index if exists public.projects_property_project_id_idx; -- covered by projects_property_project_created_idx
create index if not exists projects_property_project_created_idx
  on public.projects (property_project_id, created_at desc);

-- ── 4. Rooms that say "processing" although their last stitch failed ────────
update public.projects r
set status = 'failed',
    stage = null,
    progress = 0,
    error_message = 'The photos could not be joined. Please capture this room again.'
from (select distinct on (project_id) project_id, status
      from public.captures order by project_id, created_at desc) c
where c.project_id = r.id and c.status = 'failed' and r.status = 'processing';

commit;
