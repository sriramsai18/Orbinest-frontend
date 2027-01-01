-- Add floorplan_dimensions column to captures table

ALTER TABLE public.captures
ADD COLUMN IF NOT EXISTS floorplan_dimensions jsonb;
