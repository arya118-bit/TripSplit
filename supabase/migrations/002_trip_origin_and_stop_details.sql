-- =============================================================================
-- TripSplit Migration 002: Add trip origin, stop duration_minutes, and stop notes
-- Safe to run if you already executed the initial schema.sql
-- =============================================================================

ALTER TABLE public.trips
  ADD COLUMN IF NOT EXISTS origin text;

ALTER TABLE public.stops
  ADD COLUMN IF NOT EXISTS duration_minutes integer,
  ADD COLUMN IF NOT EXISTS notes text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'chk_stops_duration_minutes'
      AND conrelid = 'public.stops'::regclass
  ) THEN
    ALTER TABLE public.stops
      ADD CONSTRAINT chk_stops_duration_minutes
      CHECK (duration_minutes IS NULL OR duration_minutes >= 0);
  END IF;
END
$$;
