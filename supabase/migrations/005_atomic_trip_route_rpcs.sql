-- =============================================================================
-- TripSplit Migration 005: Atomic Trip Creation & Route Planning RPCs
-- Ensures trip + initial stops/leg and stop insert/reorder/delete + leg
-- reconciliation execute inside single PostgreSQL transactions.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.create_trip_with_route(
  p_title text,
  p_origin text,
  p_destination text,
  p_start_date date DEFAULT NULL,
  p_end_date date DEFAULT NULL,
  p_currency text DEFAULT 'INR',
  p_initial_mode text DEFAULT 'car',
  p_description text DEFAULT NULL
)
RETURNS public.trips
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller uuid := auth.uid();
  v_trip public.trips;
  v_origin_stop_id uuid;
  v_dest_stop_id uuid;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  INSERT INTO public.trips (
    title, description, origin, destination,
    start_date, end_date, currency, created_by
  )
  VALUES (
    trim(p_title),
    nullif(trim(coalesce(p_description, '')), ''),
    trim(p_origin),
    trim(p_destination),
    p_start_date,
    p_end_date,
    coalesce(nullif(trim(p_currency), ''), 'INR'),
    v_caller
  )
  RETURNING * INTO v_trip;

  INSERT INTO public.stops (trip_id, title, location_name, stop_order, created_by)
  VALUES (v_trip.id, trim(p_origin), trim(p_origin), 0, v_caller)
  RETURNING id INTO v_origin_stop_id;

  INSERT INTO public.stops (trip_id, title, location_name, stop_order, created_by)
  VALUES (v_trip.id, trim(p_destination), trim(p_destination), 1, v_caller)
  RETURNING id INTO v_dest_stop_id;

  INSERT INTO public.route_legs (
    trip_id, from_stop_id, to_stop_id, transport_mode, leg_order, created_by
  )
  VALUES (
    v_trip.id,
    v_origin_stop_id,
    v_dest_stop_id,
    coalesce(nullif(trim(p_initial_mode), ''), 'car'),
    0,
    v_caller
  );

  RETURN v_trip;
END;
$$;

CREATE OR REPLACE FUNCTION public.insert_stop_with_route(
  p_trip_id uuid,
  p_title text,
  p_location_name text DEFAULT NULL,
  p_arrival_at timestamptz DEFAULT NULL,
  p_departure_at timestamptz DEFAULT NULL,
  p_duration_minutes integer DEFAULT NULL,
  p_notes text DEFAULT NULL,
  p_insert_index integer DEFAULT 0,
  p_incoming_mode text DEFAULT 'car',
  p_outgoing_mode text DEFAULT 'car'
)
RETURNS public.stops
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller uuid := auth.uid();
  v_count integer;
  v_idx integer;
  v_prev_stop_id uuid;
  v_next_stop_id uuid;
  v_new_stop public.stops;
  v_leg record;
  v_order integer := 0;
BEGIN
  IF v_caller IS NULL OR NOT public.is_trip_member(p_trip_id, v_caller) THEN
    RAISE EXCEPTION 'Only active trip members can add stops';
  END IF;

  SELECT count(*) INTO v_count FROM public.stops WHERE trip_id = p_trip_id;
  v_idx := greatest(0, least(coalesce(p_insert_index, v_count), v_count));

  -- Locate neighbors before shifting
  IF v_idx > 0 THEN
    SELECT id INTO v_prev_stop_id
    FROM public.stops
    WHERE trip_id = p_trip_id
    ORDER BY stop_order ASC, id ASC
    OFFSET (v_idx - 1) LIMIT 1;
  END IF;

  IF v_idx < v_count THEN
    SELECT id INTO v_next_stop_id
    FROM public.stops
    WHERE trip_id = p_trip_id
    ORDER BY stop_order ASC, id ASC
    OFFSET v_idx LIMIT 1;
  END IF;

  -- Shift stops at or after v_idx
  UPDATE public.stops
  SET stop_order = stop_order + 1
  WHERE trip_id = p_trip_id AND stop_order >= v_idx;

  INSERT INTO public.stops (
    trip_id, title, location_name, arrival_at, departure_at,
    duration_minutes, notes, stop_order, created_by
  )
  VALUES (
    p_trip_id,
    trim(p_title),
    coalesce(nullif(trim(coalesce(p_location_name, '')), ''), trim(p_title)),
    p_arrival_at,
    p_departure_at,
    p_duration_minutes,
    nullif(trim(coalesce(p_notes, '')), ''),
    v_idx,
    v_caller
  )
  RETURNING * INTO v_new_stop;

  -- Remove replaced direct leg if inserting between two stops
  IF v_prev_stop_id IS NOT NULL AND v_next_stop_id IS NOT NULL THEN
    DELETE FROM public.route_legs
    WHERE trip_id = p_trip_id
      AND from_stop_id = v_prev_stop_id
      AND to_stop_id = v_next_stop_id;
  END IF;

  IF v_prev_stop_id IS NOT NULL THEN
    INSERT INTO public.route_legs (
      trip_id, from_stop_id, to_stop_id, transport_mode, leg_order, created_by
    )
    VALUES (
      p_trip_id, v_prev_stop_id, v_new_stop.id,
      coalesce(nullif(trim(p_incoming_mode), ''), 'car'), 0, v_caller
    );
  END IF;

  IF v_next_stop_id IS NOT NULL THEN
    INSERT INTO public.route_legs (
      trip_id, from_stop_id, to_stop_id, transport_mode, leg_order, created_by
    )
    VALUES (
      p_trip_id, v_new_stop.id, v_next_stop_id,
      coalesce(nullif(trim(p_outgoing_mode), ''), 'car'), 0, v_caller
    );
  END IF;

  -- Renumber all legs sequentially by stop order
  FOR v_leg IN
    SELECT rl.id
    FROM public.route_legs rl
    JOIN public.stops s ON s.id = rl.from_stop_id AND s.trip_id = p_trip_id
    WHERE rl.trip_id = p_trip_id
    ORDER BY s.stop_order ASC, s.id ASC
  LOOP
    UPDATE public.route_legs SET leg_order = v_order WHERE id = v_leg.id;
    v_order := v_order + 1;
  END LOOP;

  RETURN v_new_stop;
END;
$$;

CREATE OR REPLACE FUNCTION public.apply_trip_route_plan(
  p_trip_id uuid,
  p_delete_stop_id uuid DEFAULT NULL,
  p_stop_orders jsonb DEFAULT '[]'::jsonb,
  p_delete_leg_ids uuid[] DEFAULT '{}'::uuid[],
  p_update_legs jsonb DEFAULT '[]'::jsonb,
  p_insert_legs jsonb DEFAULT '[]'::jsonb
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller uuid := auth.uid();
  v_item jsonb;
BEGIN
  IF v_caller IS NULL OR NOT public.is_trip_member(p_trip_id, v_caller) THEN
    RAISE EXCEPTION 'Only active trip members can update routes';
  END IF;

  IF p_delete_stop_id IS NOT NULL THEN
    DELETE FROM public.stops
    WHERE id = p_delete_stop_id AND trip_id = p_trip_id;
  END IF;

  IF jsonb_typeof(p_stop_orders) = 'array' THEN
    FOR v_item IN SELECT * FROM jsonb_array_elements(p_stop_orders)
    LOOP
      UPDATE public.stops
      SET stop_order = (v_item->>'stop_order')::integer
      WHERE id = (v_item->>'id')::uuid AND trip_id = p_trip_id;
    END LOOP;
  END IF;

  IF coalesce(cardinality(p_delete_leg_ids), 0) > 0 THEN
    DELETE FROM public.route_legs
    WHERE trip_id = p_trip_id AND id = ANY(p_delete_leg_ids);
  END IF;

  IF jsonb_typeof(p_update_legs) = 'array' THEN
    FOR v_item IN SELECT * FROM jsonb_array_elements(p_update_legs)
    LOOP
      UPDATE public.route_legs
      SET leg_order = (v_item->>'leg_order')::integer
      WHERE id = (v_item->>'id')::uuid AND trip_id = p_trip_id;
    END LOOP;
  END IF;

  IF jsonb_typeof(p_insert_legs) = 'array' AND jsonb_array_length(p_insert_legs) > 0 THEN
    INSERT INTO public.route_legs (
      trip_id, from_stop_id, to_stop_id, transport_mode, leg_order, created_by
    )
    SELECT
      p_trip_id,
      (leg->>'from_stop_id')::uuid,
      (leg->>'to_stop_id')::uuid,
      coalesce(nullif(trim(leg->>'transport_mode'), ''), 'car'),
      (leg->>'leg_order')::integer,
      v_caller
    FROM jsonb_array_elements(p_insert_legs) AS leg;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.create_trip_with_route(text, text, text, date, date, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_trip_with_route(text, text, text, date, date, text, text, text) TO authenticated;

REVOKE ALL ON FUNCTION public.insert_stop_with_route(uuid, text, text, timestamptz, timestamptz, integer, text, integer, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.insert_stop_with_route(uuid, text, text, timestamptz, timestamptz, integer, text, integer, text, text) TO authenticated;

REVOKE ALL ON FUNCTION public.apply_trip_route_plan(uuid, uuid, jsonb, uuid[], jsonb, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.apply_trip_route_plan(uuid, uuid, jsonb, uuid[], jsonb, jsonb) TO authenticated;
