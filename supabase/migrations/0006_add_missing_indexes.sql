-- =============================================================================
-- Livnest-360 — Performance: add missing indexes
-- Migration 0006
-- =============================================================================
-- The `projects.property_project_id` column is used in every room-list
-- query (admin dashboard, public showcase, polling) but has no index.
-- Without it, each query does a sequential scan that grows with the
-- total number of rooms across all projects.
--
-- This migration adds the missing index plus a composite index for the
-- admin polling query (which filters by property_project_id + orders by
-- created_at).

-- Single-column index for FK lookups (the most common query pattern)
create index if not exists projects_property_project_id_idx
  on public.projects (property_project_id);

-- Composite index for "rooms under a project, newest first" — matches
-- the .eq("property_project_id", id).order("created_at", { ascending: false })
-- pattern used in app/projects/[id]/page.jsx and app/admin/projects/[id]/page.jsx
create index if not exists projects_property_project_created_idx
  on public.projects (property_project_id, created_at desc);
