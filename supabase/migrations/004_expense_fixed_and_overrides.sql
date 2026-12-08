-- =============================================================================
-- TripSplit Migration 004: Fixed/Advance Costs, Admin Member Overrides,
-- and Atomic Expense Create/Update RPCs
-- =============================================================================

ALTER TABLE public.expenses
  ADD COLUMN IF NOT EXISTS is_fixed_cost boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS admin_included_member_ids uuid[] NOT NULL DEFAULT '{}';

-- Drop older 10-arg overload so PostgREST RPC resolution is unambiguous
DROP FUNCTION IF EXISTS public.create_expense_with_shares(
  uuid, text, integer, uuid, jsonb, text, text, text, uuid, timestamptz
);

-- Recreate create_expense_with_shares with currency, fixed cost flag,
-- and admin-override validation for non-eligible members at incurred_at.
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

  -- Check if any selected participant was NOT active at v_incurred_at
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

-- Atomic update of an expense and its shares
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

  -- Delete old shares first so validate_expense_share trigger doesn't see stale sum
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

REVOKE ALL ON FUNCTION public.create_expense_with_shares(uuid, text, integer, uuid, jsonb, text, text, text, uuid, timestamptz, boolean, uuid[], text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_expense_with_shares(uuid, text, integer, uuid, jsonb, text, text, text, uuid, timestamptz, boolean, uuid[], text) TO authenticated;

REVOKE ALL ON FUNCTION public.update_expense_with_shares(uuid, text, integer, uuid, jsonb, text, text, text, uuid, timestamptz, boolean, uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.update_expense_with_shares(uuid, text, integer, uuid, jsonb, text, text, text, uuid, timestamptz, boolean, uuid[]) TO authenticated;
