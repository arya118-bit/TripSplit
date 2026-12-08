-- =============================================================================
-- TripSplit Migration 003: Grant table privileges to authenticated & service_role
-- Fixes PostgreSQL 42501 ("permission denied for table trips") when schema was
-- created via SQL Editor. Row Level Security (RLS) still enforces per-row access.
-- =============================================================================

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
