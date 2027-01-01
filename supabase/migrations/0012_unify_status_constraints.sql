-- =============================================================================
-- Livnest-360 — Allow every status the app and the worker actually write
-- =============================================================================
-- 0005 and 0011 each replaced the status rules and dropped values the other
-- one needed:
--   * 0011 removed projects 'capturing', so the New Room page cannot create a room.
--   * 0005 allows captures 'completed' but not 'complete' or
--     'pending_alignment_review', so the worker's final save is rejected.
--
-- This sets one rule per table that accepts all values in use. It only changes
-- constraints; no rows are modified. Safe to run more than once, and it runs in
-- a transaction, so if anything fails nothing is changed.
--
-- Run this in: Supabase Dashboard → SQL Editor
-- =============================================================================
begin;

-- ── 1. PROJECTS (rooms) ─────────────────────────────────────────────────────
alter table public.projects drop constraint if exists projects_status_check;
alter table public.projects
  add constraint projects_status_check
  check (status in (
    'draft',
    'capturing',
    'processing',
    'ready',
    'failed',
    'pending_alignment_review'
  ));

-- A room that is shown as stitched must have a panorama to show.
alter table public.projects drop constraint if exists projects_ready_has_panorama;
alter table public.projects
  add constraint projects_ready_has_panorama
  check (status not in ('ready', 'pending_alignment_review') or panorama_url is not null);

-- ── 2. CAPTURES ─────────────────────────────────────────────────────────────
-- 0000 created an unnamed rule whose automatic name varies, so drop every
-- check that mentions status (same approach as 0005).
do $$
declare
  c record;
begin
  for c in
    select conname
    from pg_constraint
    where conrelid = 'public.captures'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) like '%status%'
  loop
    execute format('alter table public.captures drop constraint if exists %I', c.conname);
  end loop;
end $$;

-- The worker writes 'complete'; 0005 renamed older rows to 'completed'. Keep both.
alter table public.captures
  add constraint captures_status_check
  check (status in (
    'pending',
    'uploading',
    'upload_partial',
    'queued',
    'pending_stitch',
    'processing',
    'complete',
    'completed',
    'failed',
    'pending_privacy_review',
    'pending_alignment_review'
  ));

commit;
