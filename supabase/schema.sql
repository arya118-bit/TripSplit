-- =============================================================================
-- TripSplit — Supabase PostgreSQL Schema, Constraints, Indexes, Triggers & RLS
-- =============================================================================
-- All monetary amounts are stored as integer paise (1 INR = 100 paise).
-- Run this script once in the Supabase Dashboard -> SQL Editor.
-- =============================================================================

-- 1. Extensions ---------------------------------------------------------------
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 2. Utility Functions (pre-table) --------------------------------------------

-- Automatically update `updated_at` timestamps on row updates
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- Generate an 8-character uppercase invite code avoiding ambiguous characters (0, O, 1, I)
CREATE OR REPLACE FUNCTION public.generate_invite_code(p_length integer DEFAULT 8)
RETURNS text
LANGUAGE plpgsql
VOLATILE
SET search_path = public, extensions
AS $$
DECLARE
  chars CONSTANT text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  bytes bytea := gen_random_bytes(p_length);
  result text := '';
  i integer;
BEGIN
  FOR i IN 0..(p_length - 1) LOOP
    result := result || substr(chars, (get_byte(bytes, i) % length(chars)) + 1, 1);
  END LOOP;
  RETURN result;
END;
$$;

-- 3. Tables -------------------------------------------------------------------

-- 3.1 Profiles (mirrors auth.users)
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text UNIQUE,
  full_name text NOT NULL DEFAULT '',
  avatar_url text,
  upi_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 3.2 Trips
CREATE TABLE IF NOT EXISTS public.trips (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL CHECK (char_length(trim(title)) > 0),
  description text,
  origin text,
  destination text,
  start_date date,
  end_date date,
  currency text NOT NULL DEFAULT 'INR' CHECK (char_length(currency) = 3),
  budget_paise integer CHECK (budget_paise IS NULL OR budget_paise >= 0),
  invite_code text NOT NULL UNIQUE DEFAULT public.generate_invite_code(8),
  created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_trips_dates CHECK (
    end_date IS NULL OR start_date IS NULL OR end_date >= start_date
  ),
  CONSTRAINT chk_trips_invite_code_format CHECK (
    invite_code = upper(trim(invite_code)) AND char_length(invite_code) >= 6
  )
);

-- 3.3 Trip Members
CREATE TABLE IF NOT EXISTS public.trip_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id uuid NOT NULL REFERENCES public.trips(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'member' CHECK (role IN ('admin', 'member')),
  joined_at timestamptz NOT NULL DEFAULT now(),
  left_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_trip_members_timestamps CHECK (
    left_at IS NULL OR left_at >= joined_at
  )
);

-- One active membership per user per trip (allows historical rows if a member leaves & rejoins)
CREATE UNIQUE INDEX IF NOT EXISTS uq_trip_members_active
  ON public.trip_members (trip_id, user_id)
  WHERE left_at IS NULL;

-- 3.4 Stops
CREATE TABLE IF NOT EXISTS public.stops (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id uuid NOT NULL REFERENCES public.trips(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(trim(title)) > 0),
  description text,
  location_name text,
  address text,
  latitude double precision CHECK (latitude IS NULL OR (latitude >= -90 AND latitude <= 90)),
  longitude double precision CHECK (longitude IS NULL OR (longitude >= -180 AND longitude <= 180)),
  stop_order integer NOT NULL DEFAULT 0 CHECK (stop_order >= 0),
  arrival_at timestamptz,
  departure_at timestamptz,
  duration_minutes integer CHECK (duration_minutes IS NULL OR duration_minutes >= 0),
  notes text,
  estimated_cost_paise integer CHECK (estimated_cost_paise IS NULL OR estimated_cost_paise >= 0),
  created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_stops_times CHECK (
    departure_at IS NULL OR arrival_at IS NULL OR departure_at >= arrival_at
  ),
  CONSTRAINT uq_stops_id_trip UNIQUE (id, trip_id)
);

-- 3.5 Route Legs (connecting two stops within the same trip)
CREATE TABLE IF NOT EXISTS public.route_legs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id uuid NOT NULL REFERENCES public.trips(id) ON DELETE CASCADE,
  from_stop_id uuid NOT NULL,
  to_stop_id uuid NOT NULL,
  transport_mode text NOT NULL DEFAULT 'other' CHECK (
    transport_mode IN ('flight', 'train', 'bus', 'car', 'cab', 'ferry', 'walk', 'bike', 'other')
  ),
  leg_order integer NOT NULL DEFAULT 0 CHECK (leg_order >= 0),
  distance_meters integer CHECK (distance_meters IS NULL OR distance_meters >= 0),
  duration_minutes integer CHECK (duration_minutes IS NULL OR duration_minutes >= 0),
  departure_at timestamptz,
  arrival_at timestamptz,
  estimated_cost_paise integer CHECK (estimated_cost_paise IS NULL OR estimated_cost_paise >= 0),
  notes text,
  created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_route_legs_distinct_stops CHECK (from_stop_id <> to_stop_id),
  CONSTRAINT chk_route_legs_times CHECK (
    arrival_at IS NULL OR departure_at IS NULL OR arrival_at >= departure_at
  ),
  CONSTRAINT fk_route_legs_from_stop FOREIGN KEY (from_stop_id, trip_id)
    REFERENCES public.stops(id, trip_id) ON DELETE CASCADE,
  CONSTRAINT fk_route_legs_to_stop FOREIGN KEY (to_stop_id, trip_id)
    REFERENCES public.stops(id, trip_id) ON DELETE CASCADE
);

-- 3.6 Expenses
CREATE TABLE IF NOT EXISTS public.expenses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id uuid NOT NULL REFERENCES public.trips(id) ON DELETE CASCADE,
  stop_id uuid REFERENCES public.stops(id) ON DELETE SET NULL,
  title text NOT NULL CHECK (char_length(trim(title)) > 0),
  description text,
  category text NOT NULL DEFAULT 'other' CHECK (
    category IN ('food', 'stay', 'transport', 'activity', 'shopping', 'other')
  ),
  amount_paise integer NOT NULL CHECK (amount_paise > 0),
  currency text NOT NULL DEFAULT 'INR' CHECK (char_length(currency) = 3),
  split_type text NOT NULL DEFAULT 'equal' CHECK (
    split_type IN ('equal', 'exact', 'percentage')
  ),
  paid_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  participant_ids uuid[] NOT NULL DEFAULT '{}',
  incurred_at timestamptz NOT NULL DEFAULT now(),
  is_fixed_cost boolean NOT NULL DEFAULT false,
  admin_included_member_ids uuid[] NOT NULL DEFAULT '{}',
  created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_expenses_id_trip UNIQUE (id, trip_id)
);

-- 3.7 Expense Shares (individual paise amounts per participant)
CREATE TABLE IF NOT EXISTS public.expense_shares (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  expense_id uuid NOT NULL,
  trip_id uuid NOT NULL REFERENCES public.trips(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  amount_paise integer NOT NULL CHECK (amount_paise >= 0),
  is_settled boolean NOT NULL DEFAULT false,
  settled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_expense_shares_expense_user UNIQUE (expense_id, user_id),
  CONSTRAINT fk_expense_shares_expense_trip FOREIGN KEY (expense_id, trip_id)
    REFERENCES public.expenses(id, trip_id) ON DELETE CASCADE,
  CONSTRAINT chk_expense_shares_settled CHECK (
    (is_settled = false AND settled_at IS NULL)
    OR (is_settled = true AND settled_at IS NOT NULL)
  )
);

-- 4. Indexes ------------------------------------------------------------------

-- Trips
CREATE INDEX IF NOT EXISTS idx_trips_created_by ON public.trips (created_by);

-- Trip Members
CREATE INDEX IF NOT EXISTS idx_trip_members_trip_id ON public.trip_members (trip_id);
CREATE INDEX IF NOT EXISTS idx_trip_members_user_id ON public.trip_members (user_id);
CREATE INDEX IF NOT EXISTS idx_trip_members_active_lookup
  ON public.trip_members (trip_id, user_id, role)
  WHERE left_at IS NULL;

-- Stops
CREATE INDEX IF NOT EXISTS idx_stops_trip_order ON public.stops (trip_id, stop_order);

-- Route Legs
CREATE INDEX IF NOT EXISTS idx_route_legs_trip_order ON public.route_legs (trip_id, leg_order);
CREATE INDEX IF NOT EXISTS idx_route_legs_from_stop ON public.route_legs (from_stop_id);
CREATE INDEX IF NOT EXISTS idx_route_legs_to_stop ON public.route_legs (to_stop_id);

-- Expenses
CREATE INDEX IF NOT EXISTS idx_expenses_trip_incurred ON public.expenses (trip_id, incurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_expenses_paid_by ON public.expenses (paid_by);
CREATE INDEX IF NOT EXISTS idx_expenses_stop_id ON public.expenses (stop_id) WHERE stop_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_expenses_participant_ids ON public.expenses USING GIN (participant_ids);

-- Expense Shares
CREATE INDEX IF NOT EXISTS idx_expense_shares_expense_id ON public.expense_shares (expense_id);
CREATE INDEX IF NOT EXISTS idx_expense_shares_trip_user ON public.expense_shares (trip_id, user_id);
CREATE INDEX IF NOT EXISTS idx_expense_shares_unsettled
  ON public.expense_shares (trip_id, user_id)
  WHERE is_settled = false;

-- 5. Triggers & Integrity Functions -------------------------------------------

-- Updated_at triggers
DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_trips_updated_at ON public.trips;
CREATE TRIGGER trg_trips_updated_at
  BEFORE UPDATE ON public.trips
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_trip_members_updated_at ON public.trip_members;
CREATE TRIGGER trg_trip_members_updated_at
  BEFORE UPDATE ON public.trip_members
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_stops_updated_at ON public.stops;
CREATE TRIGGER trg_stops_updated_at
  BEFORE UPDATE ON public.stops
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_route_legs_updated_at ON public.route_legs;
CREATE TRIGGER trg_route_legs_updated_at
  BEFORE UPDATE ON public.route_legs
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_expenses_updated_at ON public.expenses;
CREATE TRIGGER trg_expenses_updated_at
  BEFORE UPDATE ON public.expenses
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_expense_shares_updated_at ON public.expense_shares;
CREATE TRIGGER trg_expense_shares_updated_at
  BEFORE UPDATE ON public.expense_shares
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Auto-create profile when a user signs up in Supabase Auth
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name, avatar_url)
  VALUES (
    NEW.id,
    NEW.email,
    coalesce(NEW.raw_user_meta_data->>'full_name', NEW.raw_user_meta_data->>'name', split_part(coalesce(NEW.email, ''), '@', 1), ''),
    NEW.raw_user_meta_data->>'avatar_url'
  )
  ON CONFLICT (id) DO UPDATE
    SET email = EXCLUDED.email,
        full_name = CASE
          WHEN public.profiles.full_name = '' THEN EXCLUDED.full_name
          ELSE public.profiles.full_name
        END,
        avatar_url = coalesce(public.profiles.avatar_url, EXCLUDED.avatar_url);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Auto-add trip creator as active 'admin' in trip_members
CREATE OR REPLACE FUNCTION public.handle_new_trip()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.trip_members (trip_id, user_id, role, joined_at)
  VALUES (NEW.id, NEW.created_by, 'admin', now())
  ON CONFLICT DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_trips_add_creator_admin ON public.trips;
CREATE TRIGGER trg_trips_add_creator_admin
  AFTER INSERT ON public.trips
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_trip();

-- Guard trip_members updates:
-- 1) Non-admins can only update their own `left_at` (cannot change role, trip_id, user_id, or joined_at).
-- 2) Every trip must keep at least one active admin while it exists.
CREATE OR REPLACE FUNCTION public.guard_trip_member_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  caller_id uuid := auth.uid();
  caller_is_admin boolean;
  remaining_admins integer;
BEGIN
  -- Allow service-role / internal SQL migrations when auth.uid() is NULL
  IF caller_id IS NOT NULL THEN
    SELECT EXISTS (
      SELECT 1 FROM public.trip_members
      WHERE trip_id = OLD.trip_id
        AND user_id = caller_id
        AND role = 'admin'
        AND left_at IS NULL
    ) INTO caller_is_admin;

    IF NOT caller_is_admin THEN
      IF NEW.user_id <> caller_id
         OR NEW.trip_id <> OLD.trip_id
         OR NEW.user_id <> OLD.user_id
         OR NEW.role <> OLD.role
         OR NEW.joined_at <> OLD.joined_at THEN
        RAISE EXCEPTION 'Only trip admins can modify member roles or another member''s record';
      END IF;
    END IF;
  END IF;

  -- Prevent removing/demoting the last active admin
  IF OLD.role = 'admin' AND OLD.left_at IS NULL
     AND (NEW.role <> 'admin' OR NEW.left_at IS NOT NULL) THEN
    SELECT count(*) INTO remaining_admins
    FROM public.trip_members
    WHERE trip_id = OLD.trip_id
      AND id <> OLD.id
      AND role = 'admin'
      AND left_at IS NULL;

    IF remaining_admins = 0 THEN
      RAISE EXCEPTION 'A trip must have at least one active admin';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_trip_members_guard_update ON public.trip_members;
CREATE TRIGGER trg_trip_members_guard_update
  BEFORE UPDATE ON public.trip_members
  FOR EACH ROW EXECUTE FUNCTION public.guard_trip_member_update();

-- Validate expenses.stop_id belongs to the same trip, and paid_by is a member of the trip
CREATE OR REPLACE FUNCTION public.validate_expense_refs()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.stop_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.stops s
      WHERE s.id = NEW.stop_id AND s.trip_id = NEW.trip_id
    ) THEN
      RAISE EXCEPTION 'Expense stop_id must belong to the same trip';
    END IF;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.trip_members tm
    WHERE tm.trip_id = NEW.trip_id AND tm.user_id = NEW.paid_by
  ) THEN
    RAISE EXCEPTION 'Expense payer (paid_by) must be a member of the trip';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_expenses_validate_refs ON public.expenses;
CREATE TRIGGER trg_expenses_validate_refs
  BEFORE INSERT OR UPDATE ON public.expenses
  FOR EACH ROW EXECUTE FUNCTION public.validate_expense_refs();

-- Validate expense_shares: participant must belong to trip, total shares cannot exceed expense amount,
-- auto-set settled_at, and keep expenses.participant_ids synchronized.
CREATE OR REPLACE FUNCTION public.validate_expense_share()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  expense_total integer;
  shares_sum integer;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.trip_members tm
    WHERE tm.trip_id = NEW.trip_id AND tm.user_id = NEW.user_id
  ) THEN
    RAISE EXCEPTION 'Expense participant must be a member of the trip';
  END IF;

  IF NEW.is_settled = true AND NEW.settled_at IS NULL THEN
    NEW.settled_at := now();
  ELSIF NEW.is_settled = false THEN
    NEW.settled_at := NULL;
  END IF;

  SELECT amount_paise INTO expense_total
  FROM public.expenses
  WHERE id = NEW.expense_id;

  SELECT coalesce(sum(amount_paise), 0) INTO shares_sum
  FROM public.expense_shares
  WHERE expense_id = NEW.expense_id
    AND id <> coalesce(NEW.id, '00000000-0000-0000-0000-000000000000'::uuid);

  IF (shares_sum + NEW.amount_paise) > expense_total THEN
    RAISE EXCEPTION 'Sum of expense shares (% paise) cannot exceed expense amount (% paise)',
      (shares_sum + NEW.amount_paise), expense_total;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_expense_shares_validate ON public.expense_shares;
CREATE TRIGGER trg_expense_shares_validate
  BEFORE INSERT OR UPDATE ON public.expense_shares
  FOR EACH ROW EXECUTE FUNCTION public.validate_expense_share();

CREATE OR REPLACE FUNCTION public.sync_expense_participants()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  target_expense_id uuid := coalesce(NEW.expense_id, OLD.expense_id);
BEGIN
  UPDATE public.expenses e
  SET participant_ids = coalesce(
    (
      SELECT array_agg(es.user_id ORDER BY es.created_at, es.user_id)
      FROM public.expense_shares es
      WHERE es.expense_id = target_expense_id
    ),
    '{}'::uuid[]
  )
  WHERE e.id = target_expense_id;

  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_expense_shares_sync_participants ON public.expense_shares;
CREATE TRIGGER trg_expense_shares_sync_participants
  AFTER INSERT OR UPDATE OR DELETE ON public.expense_shares
  FOR EACH ROW EXECUTE FUNCTION public.sync_expense_participants();

-- 6. RLS Helper Functions -----------------------------------------------------

CREATE OR REPLACE FUNCTION public.is_trip_member(
  p_trip_id uuid,
  p_user_id uuid DEFAULT auth.uid()
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.trip_members
    WHERE trip_id = p_trip_id
      AND user_id = p_user_id
      AND left_at IS NULL
  );
$$;

CREATE OR REPLACE FUNCTION public.is_trip_admin(
  p_trip_id uuid,
  p_user_id uuid DEFAULT auth.uid()
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.trip_members
    WHERE trip_id = p_trip_id
      AND user_id = p_user_id
      AND role = 'admin'
      AND left_at IS NULL
  );
$$;

CREATE OR REPLACE FUNCTION public.shares_trip_with(
  p_other_user_id uuid,
  p_user_id uuid DEFAULT auth.uid()
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.trip_members tm_self
    JOIN public.trip_members tm_other ON tm_self.trip_id = tm_other.trip_id
    WHERE tm_self.user_id = p_user_id
      AND tm_self.left_at IS NULL
      AND tm_other.user_id = p_other_user_id
  );
$$;

-- 7. RPC Functions for Safe Client Workflows ----------------------------------

-- Join a trip using its unique invitation code without exposing all trips via SELECT RLS
CREATE OR REPLACE FUNCTION public.join_trip_by_code(p_invite_code text)
RETURNS public.trips
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_trip public.trips;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_trip
  FROM public.trips
  WHERE invite_code = upper(trim(p_invite_code));

  IF v_trip.id IS NULL THEN
    RAISE EXCEPTION 'Invalid invitation code';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.trip_members
    WHERE trip_id = v_trip.id
      AND user_id = v_user_id
      AND left_at IS NULL
  ) THEN
    INSERT INTO public.trip_members (trip_id, user_id, role, joined_at)
    VALUES (v_trip.id, v_user_id, 'member', now());
  END IF;

  RETURN v_trip;
END;
$$;

-- Admin-only: rotate a trip's invitation code
CREATE OR REPLACE FUNCTION public.regenerate_trip_invite_code(p_trip_id uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_new_code text;
BEGIN
  IF NOT public.is_trip_admin(p_trip_id) THEN
    RAISE EXCEPTION 'Only trip admins can regenerate the invitation code';
  END IF;

  v_new_code := public.generate_invite_code(8);

  UPDATE public.trips
  SET invite_code = v_new_code
  WHERE id = p_trip_id;

  RETURN v_new_code;
END;
$$;

-- Atomic expense + exact paise shares creation (expects p_shares as JSONB array: [{"user_id":"...","amount_paise":5000}, ...])
CREATE OR REPLACE FUNCTION public.create_expense_with_shares(
  p_trip_id uuid,
  p_title text,
  p_amount_paise integer,
  p_paid_by uuid,
  p_shares jsonb,
  p_category text DEFAULT 'other',
  p_split_type text DEFAULT 'equal',
  p_description text DEFAULT NULL,
  p_stop_id uuid DEFAULT NULL,
  p_incurred_at timestamptz DEFAULT now(),
  p_is_fixed_cost boolean DEFAULT false,
  p_admin_included_member_ids uuid[] DEFAULT '{}',
  p_currency text DEFAULT NULL
)
RETURNS public.expenses
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller uuid := auth.uid();
  v_is_admin boolean;
  v_expense public.expenses;
  v_shares_sum integer;
  v_participant_ids uuid[];
  v_incurred_at timestamptz := coalesce(p_incurred_at, now());
  v_trip_currency text;
  v_has_ineligible boolean;
BEGIN
  IF v_caller IS NULL OR NOT public.is_trip_member(p_trip_id, v_caller) THEN
    RAISE EXCEPTION 'Only active trip members can create expenses';
  END IF;

  v_is_admin := public.is_trip_admin(p_trip_id, v_caller);

  IF p_amount_paise IS NULL OR p_amount_paise <= 0 THEN
    RAISE EXCEPTION 'Expense amount_paise must be greater than 0';
  END IF;

  IF jsonb_typeof(p_shares) <> 'array' OR jsonb_array_length(p_shares) = 0 THEN
    RAISE EXCEPTION 'At least one participant share is required';
  END IF;

  SELECT
    coalesce(sum((s->>'amount_paise')::integer), 0),
    array_agg((s->>'user_id')::uuid)
  INTO v_shares_sum, v_participant_ids
  FROM jsonb_array_elements(p_shares) AS s;

  IF v_shares_sum <> p_amount_paise THEN
    RAISE EXCEPTION 'Sum of shares (% paise) must equal total expense (% paise)',
      v_shares_sum, p_amount_paise;
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM unnest(v_participant_ids) AS pid
    WHERE NOT EXISTS (
      SELECT 1
      FROM public.trip_members tm
      WHERE tm.trip_id = p_trip_id
        AND tm.user_id = pid
        AND tm.joined_at <= v_incurred_at
        AND (tm.left_at IS NULL OR tm.left_at >= v_incurred_at)
    )
  ) INTO v_has_ineligible;

  IF (v_has_ineligible OR coalesce(cardinality(p_admin_included_member_ids), 0) > 0) AND NOT v_is_admin THEN
    RAISE EXCEPTION 'Only trip admins can include members outside their active joined/left window';
  END IF;

  SELECT currency INTO v_trip_currency FROM public.trips WHERE id = p_trip_id;

  INSERT INTO public.expenses (
    trip_id, stop_id, title, description, category,
    amount_paise, currency, split_type, paid_by, participant_ids,
    incurred_at, is_fixed_cost, admin_included_member_ids, created_by
  )
  VALUES (
    p_trip_id,
    p_stop_id,
    p_title,
    p_description,
    p_category,
    p_amount_paise,
    coalesce(nullif(trim(p_currency), ''), v_trip_currency, 'INR'),
    p_split_type,
    p_paid_by,
    v_participant_ids,
    v_incurred_at,
    coalesce(p_is_fixed_cost, false),
    coalesce(p_admin_included_member_ids, '{}'),
    v_caller
  )
  RETURNING * INTO v_expense;

  INSERT INTO public.expense_shares (expense_id, trip_id, user_id, amount_paise)
  SELECT
    v_expense.id,
    p_trip_id,
    (s->>'user_id')::uuid,
    (s->>'amount_paise')::integer
  FROM jsonb_array_elements(p_shares) AS s;

  SELECT * INTO v_expense FROM public.expenses WHERE id = v_expense.id;
  RETURN v_expense;
END;
$$;

CREATE OR REPLACE FUNCTION public.update_expense_with_shares(
  p_expense_id uuid,
  p_title text,
  p_amount_paise integer,
  p_paid_by uuid,
  p_shares jsonb,
  p_category text DEFAULT 'other',
  p_split_type text DEFAULT 'equal',
  p_description text DEFAULT NULL,
  p_stop_id uuid DEFAULT NULL,
  p_incurred_at timestamptz DEFAULT now(),
  p_is_fixed_cost boolean DEFAULT false,
  p_admin_included_member_ids uuid[] DEFAULT '{}'
)
RETURNS public.expenses
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller uuid := auth.uid();
  v_existing public.expenses;
  v_is_admin boolean;
  v_shares_sum integer;
  v_participant_ids uuid[];
  v_incurred_at timestamptz := coalesce(p_incurred_at, now());
  v_has_ineligible boolean;
  v_updated public.expenses;
BEGIN
  SELECT * INTO v_existing FROM public.expenses WHERE id = p_expense_id;
  IF v_existing.id IS NULL THEN
    RAISE EXCEPTION 'Expense not found';
  END IF;

  IF v_caller IS NULL OR NOT public.is_trip_member(v_existing.trip_id, v_caller) THEN
    RAISE EXCEPTION 'Only active trip members can update expenses';
  END IF;

  v_is_admin := public.is_trip_admin(v_existing.trip_id, v_caller);

  IF NOT (v_is_admin OR v_existing.created_by = v_caller OR v_existing.paid_by = v_caller) THEN
    RAISE EXCEPTION 'Only trip admins, the creator, or the payer can edit this expense';
  END IF;

  IF p_amount_paise IS NULL OR p_amount_paise <= 0 THEN
    RAISE EXCEPTION 'Expense amount_paise must be greater than 0';
  END IF;

  IF jsonb_typeof(p_shares) <> 'array' OR jsonb_array_length(p_shares) = 0 THEN
    RAISE EXCEPTION 'At least one participant share is required';
  END IF;

  SELECT
    coalesce(sum((s->>'amount_paise')::integer), 0),
    array_agg((s->>'user_id')::uuid)
  INTO v_shares_sum, v_participant_ids
  FROM jsonb_array_elements(p_shares) AS s;

  IF v_shares_sum <> p_amount_paise THEN
    RAISE EXCEPTION 'Sum of shares (% paise) must equal total expense (% paise)',
      v_shares_sum, p_amount_paise;
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM unnest(v_participant_ids) AS pid
    WHERE NOT EXISTS (
      SELECT 1
      FROM public.trip_members tm
      WHERE tm.trip_id = v_existing.trip_id
        AND tm.user_id = pid
        AND tm.joined_at <= v_incurred_at
        AND (tm.left_at IS NULL OR tm.left_at >= v_incurred_at)
    )
  ) INTO v_has_ineligible;

  IF (v_has_ineligible OR coalesce(cardinality(p_admin_included_member_ids), 0) > 0) AND NOT v_is_admin THEN
    RAISE EXCEPTION 'Only trip admins can include members outside their active joined/left window';
  END IF;

  DELETE FROM public.expense_shares WHERE expense_id = p_expense_id;

  UPDATE public.expenses
  SET
    stop_id = p_stop_id,
    title = p_title,
    description = p_description,
    category = p_category,
    amount_paise = p_amount_paise,
    split_type = p_split_type,
    paid_by = p_paid_by,
    participant_ids = v_participant_ids,
    incurred_at = v_incurred_at,
    is_fixed_cost = coalesce(p_is_fixed_cost, false),
    admin_included_member_ids = coalesce(p_admin_included_member_ids, '{}')
  WHERE id = p_expense_id;

  INSERT INTO public.expense_shares (expense_id, trip_id, user_id, amount_paise)
  SELECT
    p_expense_id,
    v_existing.trip_id,
    (s->>'user_id')::uuid,
    (s->>'amount_paise')::integer
  FROM jsonb_array_elements(p_shares) AS s;

  SELECT * INTO v_updated FROM public.expenses WHERE id = p_expense_id;
  RETURN v_updated;
END;
$$;

-- Restrict RPC execution to authenticated users
REVOKE ALL ON FUNCTION public.join_trip_by_code(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.join_trip_by_code(text) TO authenticated;

REVOKE ALL ON FUNCTION public.regenerate_trip_invite_code(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.regenerate_trip_invite_code(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.create_expense_with_shares(uuid, text, integer, uuid, jsonb, text, text, text, uuid, timestamptz, boolean, uuid[], text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_expense_with_shares(uuid, text, integer, uuid, jsonb, text, text, text, uuid, timestamptz, boolean, uuid[], text) TO authenticated;

REVOKE ALL ON FUNCTION public.update_expense_with_shares(uuid, text, integer, uuid, jsonb, text, text, text, uuid, timestamptz, boolean, uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.update_expense_with_shares(uuid, text, integer, uuid, jsonb, text, text, text, uuid, timestamptz, boolean, uuid[]) TO authenticated;

-- Grant table-level privileges (RLS policies still enforce row-level access)
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.profiles,
  public.trips,
  public.trip_members,
  public.stops,
  public.route_legs,
  public.expenses,
  public.expense_shares
TO authenticated;

GRANT ALL ON TABLE
  public.profiles,
  public.trips,
  public.trip_members,
  public.stops,
  public.route_legs,
  public.expenses,
  public.expense_shares
TO service_role;

GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated, service_role;

-- Backfill profiles for any auth.users created before running this schema
INSERT INTO public.profiles (id, email, full_name, avatar_url)
SELECT
  u.id,
  u.email,
  coalesce(u.raw_user_meta_data->>'full_name', u.raw_user_meta_data->>'name', split_part(coalesce(u.email, ''), '@', 1), ''),
  u.raw_user_meta_data->>'avatar_url'
FROM auth.users u
ON CONFLICT (id) DO NOTHING;

-- 8. Row Level Security (RLS) -------------------------------------------------

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trips ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trip_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stops ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.route_legs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expense_shares ENABLE ROW LEVEL SECURITY;

-- Profiles policies
DROP POLICY IF EXISTS profiles_select_member_or_self ON public.profiles;
CREATE POLICY profiles_select_member_or_self ON public.profiles
  FOR SELECT TO authenticated
  USING (id = auth.uid() OR public.shares_trip_with(id));

DROP POLICY IF EXISTS profiles_insert_self ON public.profiles;
CREATE POLICY profiles_insert_self ON public.profiles
  FOR INSERT TO authenticated
  WITH CHECK (id = auth.uid());

DROP POLICY IF EXISTS profiles_update_self ON public.profiles;
CREATE POLICY profiles_update_self ON public.profiles
  FOR UPDATE TO authenticated
  USING (id = auth.uid())
  WITH CHECK (id = auth.uid());

-- Trips policies
DROP POLICY IF EXISTS trips_select_member ON public.trips;
CREATE POLICY trips_select_member ON public.trips
  FOR SELECT TO authenticated
  USING (public.is_trip_member(id) OR created_by = auth.uid());

DROP POLICY IF EXISTS trips_insert_authenticated ON public.trips;
CREATE POLICY trips_insert_authenticated ON public.trips
  FOR INSERT TO authenticated
  WITH CHECK (created_by = auth.uid());

DROP POLICY IF EXISTS trips_update_admin_only ON public.trips;
CREATE POLICY trips_update_admin_only ON public.trips
  FOR UPDATE TO authenticated
  USING (public.is_trip_admin(id))
  WITH CHECK (public.is_trip_admin(id));

DROP POLICY IF EXISTS trips_delete_admin_only ON public.trips;
CREATE POLICY trips_delete_admin_only ON public.trips
  FOR DELETE TO authenticated
  USING (public.is_trip_admin(id));

-- Trip Members policies
DROP POLICY IF EXISTS trip_members_select_member ON public.trip_members;
CREATE POLICY trip_members_select_member ON public.trip_members
  FOR SELECT TO authenticated
  USING (public.is_trip_member(trip_id));

DROP POLICY IF EXISTS trip_members_insert_admin_only ON public.trip_members;
CREATE POLICY trip_members_insert_admin_only ON public.trip_members
  FOR INSERT TO authenticated
  WITH CHECK (public.is_trip_admin(trip_id));

DROP POLICY IF EXISTS trip_members_update_admin_or_self_leave ON public.trip_members;
CREATE POLICY trip_members_update_admin_or_self_leave ON public.trip_members
  FOR UPDATE TO authenticated
  USING (public.is_trip_admin(trip_id) OR user_id = auth.uid())
  WITH CHECK (public.is_trip_admin(trip_id) OR user_id = auth.uid());

DROP POLICY IF EXISTS trip_members_delete_admin_only ON public.trip_members;
CREATE POLICY trip_members_delete_admin_only ON public.trip_members
  FOR DELETE TO authenticated
  USING (public.is_trip_admin(trip_id));

-- Stops policies
DROP POLICY IF EXISTS stops_select_member ON public.stops;
CREATE POLICY stops_select_member ON public.stops
  FOR SELECT TO authenticated
  USING (public.is_trip_member(trip_id));

DROP POLICY IF EXISTS stops_insert_member ON public.stops;
CREATE POLICY stops_insert_member ON public.stops
  FOR INSERT TO authenticated
  WITH CHECK (public.is_trip_member(trip_id) AND created_by = auth.uid());

DROP POLICY IF EXISTS stops_update_member ON public.stops;
CREATE POLICY stops_update_member ON public.stops
  FOR UPDATE TO authenticated
  USING (public.is_trip_member(trip_id))
  WITH CHECK (public.is_trip_member(trip_id));

DROP POLICY IF EXISTS stops_delete_admin_or_creator ON public.stops;
CREATE POLICY stops_delete_admin_or_creator ON public.stops
  FOR DELETE TO authenticated
  USING (public.is_trip_admin(trip_id) OR created_by = auth.uid());

-- Route Legs policies
DROP POLICY IF EXISTS route_legs_select_member ON public.route_legs;
CREATE POLICY route_legs_select_member ON public.route_legs
  FOR SELECT TO authenticated
  USING (public.is_trip_member(trip_id));

DROP POLICY IF EXISTS route_legs_insert_member ON public.route_legs;
CREATE POLICY route_legs_insert_member ON public.route_legs
  FOR INSERT TO authenticated
  WITH CHECK (public.is_trip_member(trip_id) AND created_by = auth.uid());

DROP POLICY IF EXISTS route_legs_update_member ON public.route_legs;
CREATE POLICY route_legs_update_member ON public.route_legs
  FOR UPDATE TO authenticated
  USING (public.is_trip_member(trip_id))
  WITH CHECK (public.is_trip_member(trip_id));

DROP POLICY IF EXISTS route_legs_delete_admin_or_creator ON public.route_legs;
CREATE POLICY route_legs_delete_admin_or_creator ON public.route_legs
  FOR DELETE TO authenticated
  USING (public.is_trip_admin(trip_id) OR created_by = auth.uid());

-- Expenses policies
DROP POLICY IF EXISTS expenses_select_member ON public.expenses;
CREATE POLICY expenses_select_member ON public.expenses
  FOR SELECT TO authenticated
  USING (public.is_trip_member(trip_id));

DROP POLICY IF EXISTS expenses_insert_member ON public.expenses;
CREATE POLICY expenses_insert_member ON public.expenses
  FOR INSERT TO authenticated
  WITH CHECK (public.is_trip_member(trip_id) AND created_by = auth.uid());

DROP POLICY IF EXISTS expenses_update_admin_creator_or_payer ON public.expenses;
CREATE POLICY expenses_update_admin_creator_or_payer ON public.expenses
  FOR UPDATE TO authenticated
  USING (
    public.is_trip_admin(trip_id)
    OR created_by = auth.uid()
    OR paid_by = auth.uid()
  )
  WITH CHECK (
    public.is_trip_admin(trip_id)
    OR created_by = auth.uid()
    OR paid_by = auth.uid()
  );

DROP POLICY IF EXISTS expenses_delete_admin_or_creator ON public.expenses;
CREATE POLICY expenses_delete_admin_or_creator ON public.expenses
  FOR DELETE TO authenticated
  USING (public.is_trip_admin(trip_id) OR created_by = auth.uid());

-- Expense Shares policies
DROP POLICY IF EXISTS expense_shares_select_member ON public.expense_shares;
CREATE POLICY expense_shares_select_member ON public.expense_shares
  FOR SELECT TO authenticated
  USING (public.is_trip_member(trip_id));

DROP POLICY IF EXISTS expense_shares_insert_member ON public.expense_shares;
CREATE POLICY expense_shares_insert_member ON public.expense_shares
  FOR INSERT TO authenticated
  WITH CHECK (public.is_trip_member(trip_id));

DROP POLICY IF EXISTS expense_shares_update_authorized ON public.expense_shares;
CREATE POLICY expense_shares_update_authorized ON public.expense_shares
  FOR UPDATE TO authenticated
  USING (
    public.is_trip_admin(trip_id)
    OR user_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.expenses e
      WHERE e.id = expense_id
        AND (e.created_by = auth.uid() OR e.paid_by = auth.uid())
    )
  )
  WITH CHECK (
    public.is_trip_admin(trip_id)
    OR user_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.expenses e
      WHERE e.id = expense_id
        AND (e.created_by = auth.uid() OR e.paid_by = auth.uid())
    )
  );

DROP POLICY IF EXISTS expense_shares_delete_admin_or_creator ON public.expense_shares;
CREATE POLICY expense_shares_delete_admin_or_creator ON public.expense_shares
  FOR DELETE TO authenticated
  USING (
    public.is_trip_admin(trip_id)
    OR EXISTS (
      SELECT 1 FROM public.expenses e
      WHERE e.id = expense_id AND e.created_by = auth.uid()
    )
  );
