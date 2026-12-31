-- =============================================================================
-- Ôn IELTS — Migration 0044: Cambridge IELTS 10–21 Dictation Progress
-- Strictly additive & idempotent. Never modifies migrations 0001–0043.
-- Stores per-user Cambridge Listening full-sentence dictation progress
-- keyed by (user_id, test_slug, part_number) with revision tracking for
-- multi-tab safety and full RLS + active account enforcement.
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.cambridge_dictation_progress (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  test_slug TEXT NOT NULL CHECK (char_length(test_slug) BETWEEN 3 AND 160),
  part_number SMALLINT NOT NULL CHECK (part_number BETWEEN 1 AND 4),
  current_index INT NOT NULL DEFAULT 0 CHECK (current_index >= 0 AND current_index <= 10000),
  completed_indices INT[] NOT NULL DEFAULT '{}'::int[],
  notes JSONB NOT NULL DEFAULT '{}'::jsonb,
  revision INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, test_slug, part_number)
);

CREATE INDEX IF NOT EXISTS idx_cambridge_dictation_progress_user_updated
  ON public.cambridge_dictation_progress (user_id, updated_at DESC);

DROP TRIGGER IF EXISTS trg_cambridge_dictation_progress_updated_at
  ON public.cambridge_dictation_progress;
CREATE TRIGGER trg_cambridge_dictation_progress_updated_at
  BEFORE UPDATE ON public.cambridge_dictation_progress
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

ALTER TABLE public.cambridge_dictation_progress ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "cambridge_dictation_progress_owner_all"
  ON public.cambridge_dictation_progress;
CREATE POLICY "cambridge_dictation_progress_owner_all"
  ON public.cambridge_dictation_progress
  FOR ALL
  TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

DO $$
BEGIN
  IF to_regprocedure('public.current_account_is_active()') IS NOT NULL THEN
    EXECUTE 'DROP POLICY IF EXISTS active_account_required ON public.cambridge_dictation_progress';
    EXECUTE 'CREATE POLICY active_account_required ON public.cambridge_dictation_progress AS RESTRICTIVE FOR ALL TO authenticated USING ((SELECT public.current_account_is_active())) WITH CHECK ((SELECT public.current_account_is_active()))';
  END IF;
END;
$$;

REVOKE ALL ON public.cambridge_dictation_progress FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.cambridge_dictation_progress TO authenticated;
GRANT ALL ON public.cambridge_dictation_progress TO service_role;
