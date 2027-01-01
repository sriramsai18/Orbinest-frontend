-- Add metadata column to captures table

ALTER TABLE public.captures
ADD COLUMN IF NOT EXISTS metadata JSONB;
