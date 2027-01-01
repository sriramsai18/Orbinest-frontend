-- =============================================================================
-- Livnest Interiors — 360° Virtual Tour Engine
-- Migration 0010: Whole-Flat Floorplan Support for Property Projects
-- =============================================================================

alter table public.property_projects
  add column if not exists floorplan_svg text,
  add column if not exists floorplan_url text,
  add column if not exists floorplan_data jsonb;

comment on column public.property_projects.floorplan_svg is
  'Architectural 2D SVG markup of the whole flat/house connecting all captured rooms';

comment on column public.property_projects.floorplan_data is
  'JSON metadata of the spatial layout, bounds, and room coordinates';
