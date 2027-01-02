-- =============================================================================
-- Orbinest: stitch queue, live progress, and when photos may be deleted
-- Migration 0015
-- =============================================================================
-- The life of one capture (captures.status):
--   uploading -> queued -> stitching -> completed, or failed
-- The room it belongs to (projects) carries what people see:
--   status  capturing -> processing -> ready / pending_alignment_review / failed
--   stage   queued -> features -> alignment -> blending -> ready
--
-- The worker on the stitching computer asks for work with claim_capture() and
-- reports back with the functions below. Only the service role can call them.
--
-- Photos are deleted after a room is finished. Every capture that exists when
-- this runs is marked keep_photos, so older photos are never deleted.
--
-- Adds columns, functions and one Realtime table. Removes no data. Safe to run
-- more than once. If anything fails, nothing is changed.
-- =============================================================================
begin;

-- ── 1. Columns ──────────────────────────────────────────────────────────────
do $$
begin
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'captures' and column_name = 'keep_photos') then
    alter table public.captures add column keep_photos boolean not null default false;
    update public.captures set keep_photos = true;
  end if;
end $$;
alter table public.captures
  add column if not exists worker            text,
  add column if not exists heartbeat_at      timestamptz,
  add column if not exists attempts          integer not null default 0,
  add column if not exists photos_deleted_at timestamptz;
alter table public.projects
  add column if not exists stage        text,
  add column if not exists can_restitch boolean not null default true;

-- ── 2. 'stitching' is a new capture status ──────────────────────────────────
alter table public.captures drop constraint if exists captures_status_check;
alter table public.captures
  add constraint captures_status_check
  check (status in (
    'pending', 'uploading', 'upload_partial', 'queued', 'pending_stitch',
    'stitching', 'processing', 'complete', 'completed', 'failed',
    'pending_privacy_review', 'pending_alignment_review'
  ));
create index if not exists captures_queue_idx
  on public.captures (created_at) where status in ('queued', 'stitching');

-- ── 3. What the worker calls ────────────────────────────────────────────────
-- Takes the oldest waiting capture. A capture whose worker has been silent for
-- 15 minutes is handed out again, at most three times in total.
create or replace function public.claim_capture(worker_name text)
returns setof public.captures language plpgsql security definer set search_path = public as $$
declare job public.captures;
begin
  with dead as (
    update public.captures set status = 'failed', error_message = 'The stitcher stopped three times on this room.'
    where status = 'stitching' and heartbeat_at < now() - interval '15 minutes' and attempts >= 3
    returning project_id)
  update public.projects set status = 'failed', stage = null, progress = 0,
         error_message = 'The stitcher stopped three times on this room.'
  where id in (select project_id from dead);

  update public.captures c
  set status = 'stitching', worker = worker_name, heartbeat_at = now(), attempts = c.attempts + 1, error_message = null
  where c.id = (select q.id from public.captures q
                where q.status = 'queued'
                   or (q.status = 'stitching' and q.heartbeat_at < now() - interval '15 minutes')
                order by q.created_at limit 1 for update skip locked)
  returning c.* into job;
  if job.id is null then return; end if;

  update public.projects set status = 'processing', stage = 'features', progress = 2, error_message = null
  where id = job.project_id;
  return next job;
end $$;

-- Also tells the queue that the worker is alive. False means: stop, the job is no longer yours.
create or replace function public.report_stitch(capture uuid, worker_name text, new_stage text, new_progress integer)
returns boolean language plpgsql security definer set search_path = public as $$
declare room uuid;
begin
  update public.captures set heartbeat_at = now()
  where id = capture and status = 'stitching' and worker = worker_name returning project_id into room;
  if room is null then return false; end if;
  update public.projects set stage = new_stage, progress = least(99, greatest(0, new_progress)) where id = room;
  return true;
end $$;

create or replace function public.finish_stitch(
  capture uuid, worker_name text, panorama text, thumbnail text, needs_review boolean default false)
returns boolean language plpgsql security definer set search_path = public as $$
declare room uuid;
begin
  update public.captures
  set status = case when needs_review then 'pending_alignment_review' else 'completed' end,
      panorama_url = panorama, thumbnail_url = thumbnail, completed_at = now(), heartbeat_at = now()
  where id = capture and status = 'stitching' and worker = worker_name returning project_id into room;
  if room is null then return false; end if;
  update public.projects
  set status = case when needs_review then 'pending_alignment_review' else 'ready' end,
      stage = 'ready', progress = 100, error_message = null, panorama_url = panorama, thumbnail_url = thumbnail
  where id = room;
  return true;
end $$;

create or replace function public.fail_stitch(capture uuid, worker_name text, reason text)
returns boolean language plpgsql security definer set search_path = public as $$
declare room uuid;
begin
  update public.captures set status = 'failed', error_message = left(reason, 500)
  where id = capture and status = 'stitching' and worker = worker_name returning project_id into room;
  if room is null then return false; end if;
  update public.projects set status = 'failed', stage = null, progress = 0, error_message = left(reason, 500)
  where id = room;
  return true;
end $$;

-- After the photos are gone, the room can no longer be stitched again.
create or replace function public.photos_deleted(capture uuid)
returns void language sql security definer set search_path = public as $$
  with done as (
    update public.captures set photos_deleted_at = now()
    where id = capture and status = 'completed' and not keep_photos returning id, project_id)
  update public.projects p set can_restitch = false
  from done where p.id = done.project_id
    and done.id = (select c.id from public.captures c where c.project_id = p.id order by c.created_at desc limit 1);
$$;

revoke execute on function public.claim_capture(text)                                from public, anon, authenticated;
revoke execute on function public.report_stitch(uuid, text, text, integer)           from public, anon, authenticated;
revoke execute on function public.finish_stitch(uuid, text, text, text, boolean)     from public, anon, authenticated;
revoke execute on function public.fail_stitch(uuid, text, text)                      from public, anon, authenticated;
revoke execute on function public.photos_deleted(uuid)                               from public, anon, authenticated;
grant  execute on function public.claim_capture(text)                                to service_role;
grant  execute on function public.report_stitch(uuid, text, text, integer)           to service_role;
grant  execute on function public.finish_stitch(uuid, text, text, text, boolean)     to service_role;
grant  execute on function public.fail_stitch(uuid, text, text)                      to service_role;
grant  execute on function public.photos_deleted(uuid)                               to service_role;

-- ── 4. Live updates ─────────────────────────────────────────────────────────
-- Realtime checks the same row rules as a normal read, so a company only hears
-- about its own rooms.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables
                     where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'projects') then
    alter publication supabase_realtime add table public.projects;
  end if;
end $$;

commit;
notify pgrst, 'reload schema';
