-- =============================================================================
-- TripSplit — Verification Queries
-- Run these in Supabase Dashboard -> SQL Editor after executing schema.sql
-- =============================================================================

-- 1. Verify all 7 tables exist and have Row Level Security enabled
SELECT
  tablename,
  rowsecurity AS rls_enabled
FROM pg_tables
WHERE schemaname = 'public'
  AND tablename IN (
    'profiles',
    'trips',
    'trip_members',
    'stops',
    'sub_locations',
    'route_legs',
    'expenses',
    'expense_shares',
    'ai_provider_configs',
    'ai_generations',
    'ai_suggestions',
    'ai_conversations'
  )
ORDER BY tablename;

-- 2. Verify all RLS policies are created
SELECT
  tablename,
  policyname,
  cmd AS command,
  roles
FROM pg_policies
WHERE schemaname = 'public'
ORDER BY tablename, policyname;

-- 3. Verify custom indexes
SELECT
  tablename,
  indexname
FROM pg_indexes
WHERE schemaname = 'public'
  AND tablename IN (
    'profiles',
    'trips',
    'trip_members',
    'stops',
    'sub_locations',
    'route_legs',
    'expenses',
    'expense_shares',
    'ai_provider_configs',
    'ai_generations',
    'ai_suggestions',
    'ai_conversations'
  )
ORDER BY tablename, indexname;

-- 4. Verify triggers & helper/RPC functions
SELECT
  trigger_name,
  event_object_table AS table_name,
  action_timing,
  event_manipulation AS event
FROM information_schema.triggers
WHERE trigger_schema = 'public'
   OR (event_object_schema = 'auth' AND trigger_name = 'on_auth_user_created')
ORDER BY event_object_table, trigger_name;

SELECT
  routine_name
FROM information_schema.routines
WHERE routine_schema = 'public'
  AND routine_type = 'FUNCTION'
ORDER BY routine_name;
