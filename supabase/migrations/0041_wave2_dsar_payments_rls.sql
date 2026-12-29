-- =============================================================================
-- Ôn IELTS — Migration 0041: Wave 2 DSAR Atomicity, GA4 Consent & Submission RLS
-- Covers:
--   - POST-014: Persist orders.analytics_consent_granted across Serverless instances
--   - POST-022: Drop real permissive write policies on 4 submission tables (replacing
--               0034's mismatched policy names) and keep SELECT-only learner access
--   - POST-010: Atomic transactional delete_user_account_data RPC scrubbing PII
-- Strictly additive & backward-compatible with migrations 0001–0040.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. POST-014: Persist GA4 analytics consent on orders
-- -----------------------------------------------------------------------------
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS analytics_consent_granted BOOLEAN NOT NULL DEFAULT FALSE;

-- -----------------------------------------------------------------------------
-- 2. POST-022: Drop actual write policies on 4 submission tables & keep SELECT
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS "test_attempts_own_or_admin" ON public.test_attempts;
DROP POLICY IF EXISTS "test_attempts_select_own_or_admin" ON public.test_attempts;
CREATE POLICY "test_attempts_select_own_or_admin" ON public.test_attempts
  FOR SELECT
  USING (auth.uid() = user_id OR public.is_admin());

DROP POLICY IF EXISTS "test_attempt_answers_own_or_admin" ON public.test_attempt_answers;
DROP POLICY IF EXISTS "test_attempt_answers_select_own_or_admin" ON public.test_attempt_answers;
CREATE POLICY "test_attempt_answers_select_own_or_admin" ON public.test_attempt_answers
  FOR SELECT
  USING (auth.uid() = user_id OR public.is_admin());

DROP POLICY IF EXISTS "writing_insert_own" ON public.writing_submissions;
DROP POLICY IF EXISTS "writing_update_own" ON public.writing_submissions;
DROP POLICY IF EXISTS "speaking_write_own" ON public.speaking_submissions;

-- -----------------------------------------------------------------------------
-- 3. POST-010: Atomic transactional DSAR user data deletion & PII scrubbing
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.delete_user_account_data(
  p_user_id UUID,
  p_normalized_email TEXT DEFAULT NULL
) RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_email TEXT := NULLIF(LOWER(BTRIM(COALESCE(p_normalized_email, ''))), '');
BEGIN
  IF COALESCE(auth.role(), current_user) <> 'service_role' THEN
    RAISE EXCEPTION 'Forbidden: service_role required' USING ERRCODE = '42501';
  END IF;

  -- Delete learner-owned rows inside one atomic transaction
  DELETE FROM public.ai_submit_locks WHERE user_id = p_user_id;
  DELETE FROM public.vocabulary_progress WHERE user_id = p_user_id;
  DELETE FROM public.user_mistake_mastery WHERE user_id = p_user_id;
  DELETE FROM public.test_session_drafts WHERE user_id = p_user_id;
  DELETE FROM public.youtube_dictation_progress WHERE user_id = p_user_id;
  DELETE FROM public.ai_conversations WHERE user_id = p_user_id;
  DELETE FROM public.course_progress WHERE user_id = p_user_id;
  DELETE FROM public.flashcard_review_logs WHERE user_id = p_user_id;
  DELETE FROM public.user_vocab_stats WHERE user_id = p_user_id;
  DELETE FROM public.flashcards WHERE user_id = p_user_id;
  DELETE FROM public.flashcard_sets WHERE user_id = p_user_id;
  DELETE FROM public.test_attempt_answers WHERE user_id = p_user_id;
  DELETE FROM public.test_attempts WHERE user_id = p_user_id;
  DELETE FROM public.writing_submissions WHERE user_id = p_user_id;
  DELETE FROM public.speaking_submissions WHERE user_id = p_user_id;
  DELETE FROM public.daily_exam_attempts WHERE user_id = p_user_id;

  IF to_regclass('public.speaking_tts_usage') IS NOT NULL THEN
    EXECUTE 'DELETE FROM public.speaking_tts_usage WHERE user_id = $1' USING p_user_id;
  END IF;

  -- Anonymize financial/accounting orders & AI usage logs (preserve tax audit trail)
  UPDATE public.orders
     SET buyer_email = NULL
   WHERE user_id = p_user_id;

  UPDATE public.ai_usage_logs
     SET user_id = NULL,
         actor_key = 'deleted'
   WHERE user_id = p_user_id;

  -- Scrub email-linked PII across newsletter, contact, and feature requests
  IF v_email IS NOT NULL THEN
    DELETE FROM public.newsletter_subscribers WHERE LOWER(email) = v_email;
    DELETE FROM public.contact_messages WHERE LOWER(email) = v_email;
    IF to_regclass('public.feature_requests') IS NOT NULL THEN
      EXECUTE 'UPDATE public.feature_requests SET email = NULL, author_name = ''Người dùng đã xóa'' WHERE LOWER(email) = $1'
        USING v_email;
    END IF;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_user_account_data(UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.delete_user_account_data(UUID, TEXT) TO service_role;
