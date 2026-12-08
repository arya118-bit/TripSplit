-- =============================================================================
-- TripSplit Migration 007: Hierarchical Sub-Locations & AI Location Mapping
-- =============================================================================
-- Separates MAIN LOCATIONS (`public.stops`, connected via `public.route_legs`)
-- from SUB-LOCATIONS (`public.sub_locations`, sightseeing spots/activities
-- grouped under a parent main location and organized day-wise).
-- Safe and idempotent to run on existing TripSplit databases.
-- =============================================================================

-- 1. Sub-Locations Table ------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.sub_locations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id uuid NOT NULL REFERENCES public.trips(id) ON DELETE CASCADE,
  parent_stop_id uuid NOT NULL,
  name text NOT NULL CHECK (char_length(trim(name)) > 0),
  address text,
  latitude double precision CHECK (latitude IS NULL OR (latitude >= -90 AND latitude <= 90)),
  longitude double precision CHECK (longitude IS NULL OR (longitude >= -180 AND longitude <= 180)),
  description text,
  category text NOT NULL DEFAULT 'sightseeing' CHECK (
    category IN (
      'sightseeing',
      'restaurant',
      'food',
      'nature',
      'history',
      'adventure',
      'shopping',
      'relaxation',
      'activity',
      'stay',
      'other'
    )
  ),
  day_number integer NOT NULL DEFAULT 1 CHECK (day_number >= 1),
  planned_date date,
  planned_time text,
  suggested_duration text,
  duration_minutes integer CHECK (duration_minutes IS NULL OR duration_minutes >= 0),
  sort_order integer NOT NULL DEFAULT 0 CHECK (sort_order >= 0),
  estimated_cost numeric CHECK (estimated_cost IS NULL OR estimated_cost >= 0),
  is_completed boolean NOT NULL DEFAULT false,
  completed_at timestamptz,
  source_ai_suggestion_id uuid REFERENCES public.ai_suggestions(id) ON DELETE SET NULL,
  created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fk_sub_locations_parent_stop FOREIGN KEY (parent_stop_id, trip_id)
    REFERENCES public.stops(id, trip_id) ON DELETE CASCADE
);

-- 2. Indexes ------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_sub_locations_trip_parent_day_order
  ON public.sub_locations (trip_id, parent_stop_id, day_number, sort_order);

CREATE INDEX IF NOT EXISTS idx_sub_locations_parent_stop
  ON public.sub_locations (parent_stop_id);

-- 3. Extend ai_suggestions for hierarchical parent matching -------------------
ALTER TABLE public.ai_suggestions
  ADD COLUMN IF NOT EXISTS parent_city_label text,
  ADD COLUMN IF NOT EXISTS matched_stop_id uuid REFERENCES public.stops(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS imported_sub_location_id uuid REFERENCES public.sub_locations(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_ai_suggestions_matched_stop
  ON public.ai_suggestions (matched_stop_id)
  WHERE matched_stop_id IS NOT NULL;

-- 4. Updated_at & Completion Timestamp Triggers -------------------------------
CREATE OR REPLACE FUNCTION public.sync_sub_location_completion()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.is_completed = true AND NEW.completed_at IS NULL THEN
    NEW.completed_at := now();
  ELSIF NEW.is_completed = false THEN
    NEW.completed_at := NULL;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sub_locations_completion ON public.sub_locations;
CREATE TRIGGER trg_sub_locations_completion
  BEFORE INSERT OR UPDATE ON public.sub_locations
  FOR EACH ROW EXECUTE FUNCTION public.sync_sub_location_completion();

DROP TRIGGER IF EXISTS trg_sub_locations_updated_at ON public.sub_locations;
CREATE TRIGGER trg_sub_locations_updated_at
  BEFORE UPDATE ON public.sub_locations
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 5. Grants & Row Level Security (RLS) ----------------------------------------
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.sub_locations TO authenticated;
GRANT ALL ON TABLE public.sub_locations TO service_role;

ALTER TABLE public.sub_locations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS sub_locations_select_member ON public.sub_locations;
CREATE POLICY sub_locations_select_member ON public.sub_locations
  FOR SELECT TO authenticated
  USING (public.is_trip_member(trip_id));

DROP POLICY IF EXISTS sub_locations_insert_member ON public.sub_locations;
CREATE POLICY sub_locations_insert_member ON public.sub_locations
  FOR INSERT TO authenticated
  WITH CHECK (public.is_trip_member(trip_id) AND created_by = auth.uid());

DROP POLICY IF EXISTS sub_locations_update_member ON public.sub_locations;
CREATE POLICY sub_locations_update_member ON public.sub_locations
  FOR UPDATE TO authenticated
  USING (public.is_trip_member(trip_id))
  WITH CHECK (public.is_trip_member(trip_id));

DROP POLICY IF EXISTS sub_locations_delete_member ON public.sub_locations;
CREATE POLICY sub_locations_delete_member ON public.sub_locations
  FOR DELETE TO authenticated
  USING (public.is_trip_member(trip_id));

-- 6. Safe Conversion RPC (Legacy Stop -> Sub-Location under Parent City) ------
-- Allows users with legacy flat routes to safely move an intermediate stop
-- under a parent main location while preserving coordinates, notes, expenses,
-- and bridging adjacent primary route legs atomically.
CREATE OR REPLACE FUNCTION public.convert_stop_to_sub_location(
  p_stop_id uuid,
  p_parent_stop_id uuid,
  p_day_number integer DEFAULT 1,
  p_category text DEFAULT 'sightseeing'
)
RETURNS public.sub_locations
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller uuid := auth.uid();
  v_stop public.stops;
  v_parent public.stops;
  v_prev_stop_id uuid;
  v_next_stop_id uuid;
  v_inherited_mode text := 'car';
  v_next_sort integer;
  v_created public.sub_locations;
  v_row record;
  v_order integer := 0;
BEGIN
  IF p_stop_id = p_parent_stop_id THEN
    RAISE EXCEPTION 'A stop cannot be converted into a sub-location of itself';
  END IF;

  SELECT * INTO v_stop FROM public.stops WHERE id = p_stop_id;
  SELECT * INTO v_parent FROM public.stops WHERE id = p_parent_stop_id;

  IF v_stop.id IS NULL OR v_parent.id IS NULL OR v_stop.trip_id <> v_parent.trip_id THEN
    RAISE EXCEPTION 'Both stops must exist in the same trip';
  END IF;

  IF v_caller IS NULL OR NOT public.is_trip_member(v_stop.trip_id, v_caller) THEN
    RAISE EXCEPTION 'Only active trip members can convert stops';
  END IF;

  SELECT coalesce(max(sort_order), -1) + 1 INTO v_next_sort
  FROM public.sub_locations
  WHERE trip_id = v_stop.trip_id
    AND parent_stop_id = p_parent_stop_id
    AND day_number = greatest(1, coalesce(p_day_number, 1));

  INSERT INTO public.sub_locations (
    trip_id,
    parent_stop_id,
    name,
    address,
    latitude,
    longitude,
    description,
    category,
    day_number,
    planned_date,
    duration_minutes,
    sort_order,
    estimated_cost,
    created_by
  )
  VALUES (
    v_stop.trip_id,
    p_parent_stop_id,
    v_stop.title,
    coalesce(nullif(trim(coalesce(v_stop.address, '')), ''), v_stop.location_name),
    v_stop.latitude,
    v_stop.longitude,
    coalesce(nullif(trim(coalesce(v_stop.description, '')), ''), v_stop.notes),
    coalesce(nullif(trim(coalesce(p_category, '')), ''), 'sightseeing'),
    greatest(1, coalesce(p_day_number, 1)),
    CASE WHEN v_stop.arrival_at IS NOT NULL THEN (v_stop.arrival_at AT TIME ZONE 'UTC')::date ELSE NULL END,
    v_stop.duration_minutes,
    v_next_sort,
    CASE WHEN v_stop.estimated_cost_paise IS NOT NULL THEN round(v_stop.estimated_cost_paise / 100.0, 2) ELSE NULL END,
    v_caller
  )
  RETURNING * INTO v_created;

  -- Reassign any expenses or child sub-locations attached to the old stop to the parent city
  UPDATE public.expenses
  SET stop_id = p_parent_stop_id
  WHERE trip_id = v_stop.trip_id AND stop_id = p_stop_id;

  UPDATE public.sub_locations
  SET parent_stop_id = p_parent_stop_id
  WHERE trip_id = v_stop.trip_id AND parent_stop_id = p_stop_id;

  -- Bridge adjacent route legs before deleting the converted stop
  SELECT rl.from_stop_id, rl.transport_mode
  INTO v_prev_stop_id, v_inherited_mode
  FROM public.route_legs rl
  WHERE rl.trip_id = v_stop.trip_id AND rl.to_stop_id = p_stop_id
  LIMIT 1;

  SELECT rl.to_stop_id
  INTO v_next_stop_id
  FROM public.route_legs rl
  WHERE rl.trip_id = v_stop.trip_id AND rl.from_stop_id = p_stop_id
  LIMIT 1;

  DELETE FROM public.stops WHERE id = p_stop_id AND trip_id = v_stop.trip_id;

  IF v_prev_stop_id IS NOT NULL AND v_next_stop_id IS NOT NULL AND v_prev_stop_id <> v_next_stop_id THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.route_legs
      WHERE trip_id = v_stop.trip_id
        AND from_stop_id = v_prev_stop_id
        AND to_stop_id = v_next_stop_id
    ) THEN
      INSERT INTO public.route_legs (
        trip_id, from_stop_id, to_stop_id, transport_mode, leg_order, created_by
      )
      VALUES (
        v_stop.trip_id,
        v_prev_stop_id,
        v_next_stop_id,
        coalesce(v_inherited_mode, 'car'),
        0,
        v_caller
      );
    END IF;
  END IF;

  -- Renumber stops and legs sequentially
  v_order := 0;
  FOR v_row IN
    SELECT id FROM public.stops
    WHERE trip_id = v_stop.trip_id
    ORDER BY stop_order ASC, id ASC
  LOOP
    UPDATE public.stops SET stop_order = v_order WHERE id = v_row.id;
    v_order := v_order + 1;
  END LOOP;

  v_order := 0;
  FOR v_row IN
    SELECT rl.id
    FROM public.route_legs rl
    JOIN public.stops s ON s.id = rl.from_stop_id AND s.trip_id = v_stop.trip_id
    WHERE rl.trip_id = v_stop.trip_id
    ORDER BY s.stop_order ASC, s.id ASC
  LOOP
    UPDATE public.route_legs SET leg_order = v_order WHERE id = v_row.id;
    v_order := v_order + 1;
  END LOOP;

  RETURN v_created;
END;
$$;

REVOKE ALL ON FUNCTION public.convert_stop_to_sub_location(uuid, uuid, integer, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.convert_stop_to_sub_location(uuid, uuid, integer, text) TO authenticated;
