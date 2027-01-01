-- =============================================================================
-- Livnest Interiors — 360° Virtual Tour Engine
-- Migration 0004: Stitching progress tracking
-- =============================================================================

-- Add progress column to projects table to support real-time percentage indicators.
alter table public.projects
  add column if not exists progress integer not null default 0;

-- Constraint to ensure progress stays in valid percentage range (0-100)
alter table public.projects
  drop constraint if exists projects_progress_check;
alter table public.projects
  add constraint projects_progress_check
  check (progress >= 0 and progress <= 100);
