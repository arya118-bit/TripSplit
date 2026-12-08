-- =============================================================================
-- TripSplit Migration 006: AI Travel Assistant Tables & Row Level Security
-- Stores AI generation history, itinerary suggestions, conversations, and
-- non-secret provider metadata. Raw API keys are NEVER stored in the database.
-- =============================================================================

-- 1. Non-secret per-user provider metadata (NEVER stores full API keys)
CREATE TABLE IF NOT EXISTS public.ai_provider_configs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  provider_id text NOT NULL CHECK (
    provider_id IN ('openai', 'anthropic', 'gemini')
  ),
  preferred_model text,
  has_user_key boolean NOT NULL DEFAULT false,
  key_last4 text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_ai_provider_configs_user_provider UNIQUE (user_id, provider_id)
);

-- 2. AI generation history per trip
CREATE TABLE IF NOT EXISTS public.ai_generations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id uuid NOT NULL REFERENCES public.trips(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  provider_id text NOT NULL CHECK (
    provider_id IN ('openai', 'anthropic', 'gemini')
  ),
  model text NOT NULL,
  generation_type text NOT NULL DEFAULT 'initial' CHECK (
    generation_type IN ('initial', 'refinement')
  ),
  preferences jsonb NOT NULL DEFAULT '{}'::jsonb,
  trip_summary text,
  itinerary_json jsonb,
  status text NOT NULL DEFAULT 'success' CHECK (status IN ('success', 'error')),
  error_code text,
  error_message text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 3. Individual AI itinerary suggestions linked to a trip & generation
CREATE TABLE IF NOT EXISTS public.ai_suggestions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id uuid NOT NULL REFERENCES public.trips(id) ON DELETE CASCADE,
  generation_id uuid NOT NULL REFERENCES public.ai_generations(id) ON DELETE CASCADE,
  day_number integer NOT NULL CHECK (day_number >= 1),
  day_date text,
  sort_order integer NOT NULL DEFAULT 0 CHECK (sort_order >= 0),
  name text NOT NULL CHECK (char_length(trim(name)) > 0),
  location text,
  latitude double precision CHECK (latitude IS NULL OR (latitude >= -90 AND latitude <= 90)),
  longitude double precision CHECK (longitude IS NULL OR (longitude >= -180 AND longitude <= 180)),
  coord_source text NOT NULL DEFAULT 'none' CHECK (
    coord_source IN ('nominatim', 'stop_db', 'none')
  ),
  description text,
  suggested_duration text,
  duration_minutes integer CHECK (duration_minutes IS NULL OR duration_minutes >= 0),
  category text,
  estimated_cost numeric,
  status text NOT NULL DEFAULT 'pending' CHECK (
    status IN ('pending', 'accepted', 'rejected', 'imported')
  ),
  imported_stop_id uuid REFERENCES public.stops(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 4. AI conversation history per trip
CREATE TABLE IF NOT EXISTS public.ai_conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id uuid NOT NULL REFERENCES public.trips(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  generation_id uuid REFERENCES public.ai_generations(id) ON DELETE SET NULL,
  role text NOT NULL CHECK (role IN ('user', 'assistant')),
  provider_id text,
  model text,
  message text NOT NULL CHECK (char_length(trim(message)) > 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_ai_provider_configs_user ON public.ai_provider_configs (user_id);
CREATE INDEX IF NOT EXISTS idx_ai_generations_trip_created ON public.ai_generations (trip_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_generations_user_created ON public.ai_generations (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_suggestions_trip_gen ON public.ai_suggestions (trip_id, generation_id, day_number, sort_order);
CREATE INDEX IF NOT EXISTS idx_ai_conversations_trip_created ON public.ai_conversations (trip_id, created_at ASC);

-- Updated_at triggers
DROP TRIGGER IF EXISTS trg_ai_provider_configs_updated_at ON public.ai_provider_configs;
CREATE TRIGGER trg_ai_provider_configs_updated_at
  BEFORE UPDATE ON public.ai_provider_configs
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_ai_suggestions_updated_at ON public.ai_suggestions;
CREATE TRIGGER trg_ai_suggestions_updated_at
  BEFORE UPDATE ON public.ai_suggestions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Grants
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.ai_provider_configs,
  public.ai_generations,
  public.ai_suggestions,
  public.ai_conversations
TO authenticated;

GRANT ALL ON TABLE
  public.ai_provider_configs,
  public.ai_generations,
  public.ai_suggestions,
  public.ai_conversations
TO service_role;

-- Row Level Security (RLS)
ALTER TABLE public.ai_provider_configs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_generations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_suggestions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_conversations ENABLE ROW LEVEL SECURITY;

-- ai_provider_configs: private to owning user only
DROP POLICY IF EXISTS ai_provider_configs_select_self ON public.ai_provider_configs;
CREATE POLICY ai_provider_configs_select_self ON public.ai_provider_configs
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS ai_provider_configs_insert_self ON public.ai_provider_configs;
CREATE POLICY ai_provider_configs_insert_self ON public.ai_provider_configs
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS ai_provider_configs_update_self ON public.ai_provider_configs;
CREATE POLICY ai_provider_configs_update_self ON public.ai_provider_configs
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS ai_provider_configs_delete_self ON public.ai_provider_configs;
CREATE POLICY ai_provider_configs_delete_self ON public.ai_provider_configs
  FOR DELETE TO authenticated
  USING (user_id = auth.uid());

-- ai_generations: active trip members only
DROP POLICY IF EXISTS ai_generations_select_member ON public.ai_generations;
CREATE POLICY ai_generations_select_member ON public.ai_generations
  FOR SELECT TO authenticated
  USING (public.is_trip_member(trip_id));

DROP POLICY IF EXISTS ai_generations_insert_member ON public.ai_generations;
CREATE POLICY ai_generations_insert_member ON public.ai_generations
  FOR INSERT TO authenticated
  WITH CHECK (public.is_trip_member(trip_id) AND user_id = auth.uid());

DROP POLICY IF EXISTS ai_generations_delete_admin_or_creator ON public.ai_generations;
CREATE POLICY ai_generations_delete_admin_or_creator ON public.ai_generations
  FOR DELETE TO authenticated
  USING (public.is_trip_admin(trip_id) OR user_id = auth.uid());

-- ai_suggestions: active trip members only
DROP POLICY IF EXISTS ai_suggestions_select_member ON public.ai_suggestions;
CREATE POLICY ai_suggestions_select_member ON public.ai_suggestions
  FOR SELECT TO authenticated
  USING (public.is_trip_member(trip_id));

DROP POLICY IF EXISTS ai_suggestions_insert_member ON public.ai_suggestions;
CREATE POLICY ai_suggestions_insert_member ON public.ai_suggestions
  FOR INSERT TO authenticated
  WITH CHECK (public.is_trip_member(trip_id));

DROP POLICY IF EXISTS ai_suggestions_update_member ON public.ai_suggestions;
CREATE POLICY ai_suggestions_update_member ON public.ai_suggestions
  FOR UPDATE TO authenticated
  USING (public.is_trip_member(trip_id))
  WITH CHECK (public.is_trip_member(trip_id));

DROP POLICY IF EXISTS ai_suggestions_delete_member ON public.ai_suggestions;
CREATE POLICY ai_suggestions_delete_member ON public.ai_suggestions
  FOR DELETE TO authenticated
  USING (public.is_trip_member(trip_id));

-- ai_conversations: active trip members only
DROP POLICY IF EXISTS ai_conversations_select_member ON public.ai_conversations;
CREATE POLICY ai_conversations_select_member ON public.ai_conversations
  FOR SELECT TO authenticated
  USING (public.is_trip_member(trip_id));

DROP POLICY IF EXISTS ai_conversations_insert_member ON public.ai_conversations;
CREATE POLICY ai_conversations_insert_member ON public.ai_conversations
  FOR INSERT TO authenticated
  WITH CHECK (public.is_trip_member(trip_id) AND user_id = auth.uid());

DROP POLICY IF EXISTS ai_conversations_delete_admin_or_creator ON public.ai_conversations;
CREATE POLICY ai_conversations_delete_admin_or_creator ON public.ai_conversations
  FOR DELETE TO authenticated
  USING (public.is_trip_admin(trip_id) OR user_id = auth.uid());
