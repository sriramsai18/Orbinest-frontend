-- =============================================================================
-- Livnest-360 — Reconcile status CHECK constraints
-- Migration 0005
-- =============================================================================
-- BACKGROUND
--   Two earlier migrations defined CONFLICTING status constraints on the
--   `captures` table:
--     • 0000_sql_editor.sql  — inline (unnamed) CHECK allowing 'completed'
--     • 0002_guided_capture.sql — named `captures_status_check` allowing 'complete'
--   If both are live, their intersection excludes BOTH 'complete' and
--   'completed', so the worker's final update_capture() crashes no matter
--   which spelling it uses — leaving projects stuck in "processing".
--
--   Separately, the frontend now inserts projects with status='capturing'
--   before the capture begins, but 0002's `projects_status_check` only
--   allows ('processing', 'ready', 'failed') — so that insert fails.
--
-- THIS MIGRATION
--   1. Replaces `captures.status` constraints with a single canonical
--      `captures_status_check` using the full 0000 vocabulary (with
--      'completed', NOT 'complete').
--   2. Replaces `projects_status_check` to include 'capturing'.
--
-- Run this in: Supabase Dashboard → SQL Editor
-- =============================================================================

-- ── 1. CAPTURES: canonical status constraint ───────────────────────────────
-- Drop the 0002 named constraint if it exists.
alter table public.captures
  drop constraint if exists captures_status_check;

-- Drop any inline (unnamed) CHECK constraint on captures.status that 0000 may
-- have created. We identify it via pg_constraint so the DROP is safe whether
-- or not it is present. The inline constraint from 0000 is auto-named
-- (typically "captures_status_check" on some Supabase versions, or
-- "captures_status_check1" if a name collision occurred) — dropping by the
-- known name above plus this dynamic block covers both cases.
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

-- Re-add a single canonical constraint. 'completed' (not 'complete') is the
-- spelling used by the Python worker and by migration 0000.
alter table public.captures
  add constraint captures_status_check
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
  ));

-- ── 2. PROJECTS: allow the pre-capture 'capturing' state ───────────────────
alter table public.projects
  drop constraint if exists projects_status_check;

alter table public.projects
  add constraint projects_status_check
  check (status in ('capturing', 'processing', 'ready', 'failed'));

-- ── 3. Backfill any rows stuck in the old 'complete' spelling ──────────────
-- If any captures rows were written with the 0002 spelling before this
-- migration, normalize them to 'completed' so they satisfy the new
-- constraint. (No-op if none exist.)
update public.captures set status = 'completed' where status = 'complete';