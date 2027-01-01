-- =============================================================================
-- Livnest-360 — Captures: align schema with worker writes
-- Migration 0007
-- =============================================================================
-- History: `captures` was originally defined in two places
--   - 0000_sql_editor.sql  (rich: room_type, ocr_labels, floorplan_svg, …)
--   - 0002_guided_capture.sql (lean: id/project_id/user_id/status/frames/…)
-- Whichever migration ran first won (both used `create table if not exists`),
-- and on the deployed project the lean shape won. The Python worker has
-- always written the rich columns, so every capture finished with a
-- PostgREST PGRST204 error on the final update_capture(...) PATCH and was
-- flipped to status='failed' even when the panorama + floorplan had
-- already been uploaded successfully.
--
-- This migration brings the lean `captures` table up to the rich shape by
-- adding every column the worker currently writes. All ADD COLUMNs use
-- IF NOT EXISTS so the file is idempotent and safe to re-run.
--
-- IMPORTANT: After running this migration, reload PostgREST's schema
-- cache or the worker will keep hitting PGRST204 until it does:
--
--   Supabase Dashboard → API → "Reload schema cache"
--   or from psql:  NOTIFY pgrst, 'reload schema';
-- =============================================================================

-- Pipeline outputs (Stage 9 — Deployment)
alter table public.captures
  add column if not exists panorama_url         text,
  add column if not exists panorama_ktx2_url    text,
  add column if not exists thumbnail_url        text,
  add column if not exists floorplan_url        text,
  add column if not exists floorplan_svg        text,
  add column if not exists floorplan_dimensions jsonb,
  add column if not exists floorplan_warnings   jsonb;

-- AI outputs
alter table public.captures
  add column if not exists room_type       text,
  add column if not exists room_confidence float,
  add column if not exists ocr_labels      jsonb default '[]'::jsonb;

-- Reserved for V1.5 (always NULL in V1 — Gaussian Splat, deferred)
alter table public.captures
  add column if not exists ply_url         text;

-- Sanity guard: the dashboard reads captures.room_type as a plain string.
-- jsonb arrays would silently break the .eq() filter, so leave defaults
-- as NULL / [] and let the worker overwrite them with proper values.
