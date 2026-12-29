-- =============================================================================
-- Migration 0042: Wave 3 — Hot Indexes, Function Search Path & Lock Hygiene
-- Covers: POST-040 (operational lock cleanup only; learner history preserved),
--         POST-051 (missing hot indexes + handle_updated_at immutable search_path)
-- =============================================================================

-- 1. POST-051: Lock down mutable search_path on handle_updated_at() trigger helper
CREATE OR REPLACE FUNCTION public.handle_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at = pg_catalog.now();
  RETURN NEW;
END;
$$;

-- 2. POST-051: Missing hot indexes verified against production query patterns
CREATE INDEX IF NOT EXISTS idx_referrals_referrer_id
  ON public.referrals (referrer_id);

CREATE INDEX IF NOT EXISTS idx_flashcard_sets_user_id
  ON public.flashcard_sets (user_id);

CREATE INDEX IF NOT EXISTS idx_flashcards_set_id
  ON public.flashcards (set_id);

-- Partial index tailored for Mistake Notebook (only incorrect answers per user/skill)
CREATE INDEX IF NOT EXISTS idx_attempt_answers_user_wrong_skill
  ON public.test_attempt_answers (user_id, skill, created_at DESC)
  WHERE is_correct = FALSE;

CREATE INDEX IF NOT EXISTS idx_ai_cache_expires_at
  ON public.ai_cache (expires_at);

CREATE INDEX IF NOT EXISTS idx_test_session_drafts_updated_at
  ON public.test_session_drafts (updated_at);

CREATE INDEX IF NOT EXISTS idx_profiles_last_active_date
  ON public.profiles (last_active_date)
  WHERE last_active_date IS NOT NULL;

-- 3. POST-040: Safe operational-only cleanup RPC for expired AI submit locks
--    (Never deletes learner test_attempt_answers, ai_usage_logs, or review logs.)
CREATE OR REPLACE FUNCTION public.prune_expired_ai_submit_locks(
  p_older_than INTERVAL DEFAULT INTERVAL '1 hour'
)
RETURNS INT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_deleted INT := 0;
BEGIN
  DELETE FROM public.ai_submit_locks
  WHERE expires_at < NOW() - p_older_than;
  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  RETURN v_deleted;
END;
$$;

REVOKE ALL ON FUNCTION public.prune_expired_ai_submit_locks(INTERVAL)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.prune_expired_ai_submit_locks(INTERVAL)
  TO service_role;
