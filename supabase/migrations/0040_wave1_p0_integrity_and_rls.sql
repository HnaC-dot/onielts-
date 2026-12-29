-- =============================================================================
-- Ôn IELTS — Migration 0040: Wave 1 P0 Integrity, AI Submit Locks & RLS
-- Covers:
--   - POST-001: Preserve valid global profiles.streak_count in submit_vocabloop_review
--   - POST-007: Fix v_existing_log BIGINT type mismatch (was UUID -> SQLSTATE 22P02)
--               and handle concurrent duplicate review_event_id atomically
--   - POST-011: Add RESTRICTIVE active_account_required policy on vocabulary_progress
--   - POST-004: Add Postgres-backed atomic ai_submit_locks table & claim/complete/release RPCs
--   - POST-005 & POST-049: Filter hide_from_leaderboard, is_locked & duration_seconds >= 45
--               in daily_exam_leaderboard_public view
-- Strictly additive & backward-compatible with migrations 0001–0039.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. POST-001 + POST-007: Fix submit_vocabloop_review (BIGINT log ID + global streak)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.submit_vocabloop_review(
  p_user_id UUID,
  p_card_id UUID,
  p_rating SMALLINT,
  p_exercise_level SMALLINT,
  p_response_ms INT,
  p_used_hint BOOLEAN,
  p_fsrs_state SMALLINT,
  p_fsrs_stability REAL,
  p_fsrs_difficulty REAL,
  p_fsrs_elapsed_days INT,
  p_fsrs_scheduled_days INT,
  p_fsrs_lapses INT,
  p_next_review_at TIMESTAMPTZ,
  p_mastery_level SMALLINT,
  p_xp_delta INT DEFAULT 10,
  p_ease_factor NUMERIC(4,2) DEFAULT NULL,
  p_review_event_id TEXT DEFAULT NULL
) RETURNS TABLE (
  card_id UUID,
  current_streak INT,
  longest_streak INT,
  streak_shields SMALLINT,
  total_xp INT,
  daily_goal SMALLINT,
  last_study_date DATE,
  shield_used BOOLEAN,
  xp_awarded INT,
  idempotent BOOLEAN
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_today DATE := (NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date;
  v_yesterday DATE := ((NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date - INTERVAL '1 day')::date;
  v_existing_card UUID;
  v_prev_last_review TIMESTAMPTZ;
  v_prev_next_review TIMESTAMPTZ;
  v_cur_streak INT := 0;
  v_long_streak INT := 0;
  v_shields SMALLINT := 2;
  v_xp INT := 0;
  v_goal SMALLINT := 12;
  v_last_date DATE := NULL;
  v_shield_used BOOLEAN := FALSE;
  v_is_due BOOLEAN := TRUE;
  v_safe_xp INT := GREATEST(0, LEAST(50, COALESCE(p_xp_delta, 10)));
  v_clean_event_id TEXT := NULLIF(BTRIM(COALESCE(p_review_event_id, '')), '');
  v_existing_log BIGINT;
  v_inserted_log BIGINT;
BEGIN
  IF COALESCE(auth.role(), current_user) <> 'service_role'
     AND (auth.uid() IS NULL OR auth.uid() <> p_user_id) THEN
    RAISE EXCEPTION 'Forbidden: caller does not match p_user_id' USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (
    SELECT 1
      FROM public.profiles
     WHERE id = p_user_id
       AND NOT COALESCE(is_locked, FALSE)
  ) THEN
    RAISE EXCEPTION 'Forbidden: account is locked or missing' USING ERRCODE = '42501';
  END IF;

  IF p_rating NOT BETWEEN 1 AND 4 THEN
    RAISE EXCEPTION 'Invalid FSRS rating' USING ERRCODE = '22023';
  END IF;
  IF p_exercise_level NOT BETWEEN 1 AND 4 THEN
    RAISE EXCEPTION 'Invalid exercise_level' USING ERRCODE = '22023';
  END IF;
  IF p_mastery_level NOT BETWEEN 1 AND 4 THEN
    RAISE EXCEPTION 'Invalid mastery_level' USING ERRCODE = '22023';
  END IF;
  IF p_fsrs_state NOT BETWEEN 0 AND 3 THEN
    RAISE EXCEPTION 'Invalid fsrs_state' USING ERRCODE = '22023';
  END IF;

  -- Lock the target card first so concurrent duplicate events serialize cleanly.
  SELECT f.id, f.last_review_at, f.next_review_at
    INTO v_existing_card, v_prev_last_review, v_prev_next_review
    FROM public.flashcards f
   WHERE f.id = p_card_id
     AND f.user_id = p_user_id
     FOR UPDATE;

  IF v_existing_card IS NULL THEN
    RAISE EXCEPTION 'Flashcard not found or not owned by user' USING ERRCODE = 'P0002';
  END IF;

  -- POST-007: Check idempotency using BIGINT (matches flashcard_review_logs.id).
  IF v_clean_event_id IS NOT NULL THEN
    SELECT l.id INTO v_existing_log
      FROM public.flashcard_review_logs l
     WHERE l.user_id = p_user_id
       AND l.review_event_id = v_clean_event_id
     LIMIT 1;

    IF v_existing_log IS NOT NULL THEN
      SELECT s.current_streak, s.longest_streak, s.streak_shields, s.total_xp, s.daily_goal, s.last_study_date
        INTO v_cur_streak, v_long_streak, v_shields, v_xp, v_goal, v_last_date
        FROM public.user_vocab_stats s
       WHERE s.user_id = p_user_id;

      RETURN QUERY SELECT
        p_card_id,
        COALESCE(v_cur_streak, 0),
        COALESCE(v_long_streak, 0),
        COALESCE(v_shields, 2::smallint),
        COALESCE(v_xp, 0),
        COALESCE(v_goal, 12::smallint),
        v_last_date,
        FALSE,
        0,
        TRUE;
      RETURN;
    END IF;
  END IF;

  -- Insert review log atomically before mutating card/stats so any concurrent duplicate
  -- event hitting the unique index exits idempotently without double-advancing FSRS/XP.
  INSERT INTO public.flashcard_review_logs (
    user_id,
    card_id,
    rating,
    exercise_level,
    response_ms,
    used_hint,
    reviewed_at,
    review_event_id
  ) VALUES (
    p_user_id,
    p_card_id,
    p_rating,
    p_exercise_level,
    GREATEST(0, COALESCE(p_response_ms, 0)),
    COALESCE(p_used_hint, FALSE),
    NOW(),
    v_clean_event_id
  )
  ON CONFLICT (user_id, review_event_id) WHERE review_event_id IS NOT NULL
  DO NOTHING
  RETURNING id INTO v_inserted_log;

  IF v_clean_event_id IS NOT NULL AND v_inserted_log IS NULL THEN
    SELECT s.current_streak, s.longest_streak, s.streak_shields, s.total_xp, s.daily_goal, s.last_study_date
      INTO v_cur_streak, v_long_streak, v_shields, v_xp, v_goal, v_last_date
      FROM public.user_vocab_stats s
     WHERE s.user_id = p_user_id;

    RETURN QUERY SELECT
      p_card_id,
      COALESCE(v_cur_streak, 0),
      COALESCE(v_long_streak, 0),
      COALESCE(v_shields, 2::smallint),
      COALESCE(v_xp, 0),
      COALESCE(v_goal, 12::smallint),
      v_last_date,
      FALSE,
      0,
      TRUE;
    RETURN;
  END IF;

  -- MASTER-040: Prevent XP farming by awarding XP ONLY when card is new or genuinely due.
  v_is_due := (v_prev_last_review IS NULL OR v_prev_next_review IS NULL OR v_prev_next_review <= NOW());
  IF NOT v_is_due THEN
    v_safe_xp := 0;
  END IF;

  UPDATE public.flashcards
     SET fsrs_state = p_fsrs_state,
         fsrs_stability = GREATEST(0, COALESCE(p_fsrs_stability, 0)),
         fsrs_difficulty = GREATEST(0, COALESCE(p_fsrs_difficulty, 0)),
         fsrs_elapsed_days = GREATEST(0, COALESCE(p_fsrs_elapsed_days, 0)),
         fsrs_scheduled_days = GREATEST(0, COALESCE(p_fsrs_scheduled_days, 0)),
         fsrs_lapses = GREATEST(0, COALESCE(p_fsrs_lapses, 0)),
         last_review_at = NOW(),
         next_review_at = p_next_review_at,
         mastery_level = p_mastery_level,
         interval_days = GREATEST(0, COALESCE(p_fsrs_scheduled_days, 0)),
         repetitions = CASE
           WHEN p_rating = 1 THEN 0
           ELSE GREATEST(0, repetitions) + 1
         END,
         ease_factor = COALESCE(p_ease_factor, ease_factor)
   WHERE id = p_card_id
     AND user_id = p_user_id;

  INSERT INTO public.user_vocab_stats (user_id)
  VALUES (p_user_id)
  ON CONFLICT (user_id) DO NOTHING;

  SELECT s.current_streak, s.longest_streak, s.streak_shields, s.total_xp, s.daily_goal, s.last_study_date
    INTO v_cur_streak, v_long_streak, v_shields, v_xp, v_goal, v_last_date
    FROM public.user_vocab_stats s
   WHERE s.user_id = p_user_id
   FOR UPDATE;

  IF v_last_date IS NULL THEN
    v_cur_streak := 1;
  ELSIF v_last_date = v_today THEN
    v_cur_streak := GREATEST(1, v_cur_streak);
  ELSIF v_last_date = v_yesterday THEN
    v_cur_streak := GREATEST(1, v_cur_streak) + 1;
  ELSIF v_last_date = (v_today - INTERVAL '2 days')::date AND v_shields > 0 THEN
    v_shields := v_shields - 1;
    v_shield_used := TRUE;
    v_cur_streak := GREATEST(1, v_cur_streak) + 1;
  ELSE
    v_cur_streak := 1;
  END IF;

  v_long_streak := GREATEST(v_long_streak, v_cur_streak);
  v_xp := v_xp + v_safe_xp;

  UPDATE public.user_vocab_stats
     SET current_streak = v_cur_streak,
         longest_streak = v_long_streak,
         streak_shields = v_shields,
         total_xp = v_xp,
         last_study_date = v_today,
         updated_at = NOW()
   WHERE user_id = p_user_id;

  -- POST-001: Update global profile streak cleanly without wiping an active streak
  -- (and without keeping an expired streak when last_active_date < yesterday).
  UPDATE public.profiles
     SET streak_count = CASE
           WHEN last_active_date = v_today THEN GREATEST(COALESCE(streak_count, 0), v_cur_streak, 1)
           WHEN last_active_date = v_yesterday THEN GREATEST(COALESCE(streak_count, 0) + 1, v_cur_streak)
           ELSE GREATEST(v_cur_streak, 1)
         END,
         last_active_date = v_today
   WHERE id = p_user_id;

  RETURN QUERY SELECT
    p_card_id,
    v_cur_streak,
    v_long_streak,
    v_shields,
    v_xp,
    v_goal,
    v_today,
    v_shield_used,
    v_safe_xp,
    FALSE;
END;
$$;

REVOKE ALL ON FUNCTION public.submit_vocabloop_review(
  UUID, UUID, SMALLINT, SMALLINT, INT, BOOLEAN, SMALLINT, REAL, REAL, INT, INT, INT, TIMESTAMPTZ, SMALLINT, INT, NUMERIC, TEXT
) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.submit_vocabloop_review(
  UUID, UUID, SMALLINT, SMALLINT, INT, BOOLEAN, SMALLINT, REAL, REAL, INT, INT, INT, TIMESTAMPTZ, SMALLINT, INT, NUMERIC, TEXT
) TO service_role;

-- -----------------------------------------------------------------------------
-- 2. POST-011: RESTRICTIVE locked-account RLS policy on vocabulary_progress
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS active_account_required ON public.vocabulary_progress;
CREATE POLICY active_account_required
  ON public.vocabulary_progress
  AS RESTRICTIVE
  FOR ALL
  TO authenticated
  USING ((SELECT public.current_account_is_active()))
  WITH CHECK ((SELECT public.current_account_is_active()));

-- -----------------------------------------------------------------------------
-- 3. POST-004: Cross-instance atomic AI submission locks in Postgres
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.ai_submit_locks (
  scope TEXT NOT NULL CHECK (scope IN ('writing', 'speaking')),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  submission_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('in_flight', 'completed')),
  response_body JSONB,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (scope, user_id, submission_id)
);

CREATE INDEX IF NOT EXISTS idx_ai_submit_locks_expires_at
  ON public.ai_submit_locks (expires_at);

ALTER TABLE public.ai_submit_locks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ai_submit_locks FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.ai_submit_locks TO service_role;

CREATE OR REPLACE FUNCTION public.claim_ai_submit_lock(
  p_scope TEXT,
  p_user_id UUID,
  p_submission_id TEXT,
  p_ttl_seconds INT DEFAULT 90
) RETURNS TABLE (
  state TEXT,
  response_body JSONB
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_clean_id TEXT := NULLIF(BTRIM(COALESCE(p_submission_id, '')), '');
  v_ttl INT := GREATEST(15, LEAST(600, COALESCE(p_ttl_seconds, 90)));
  v_inserted TEXT;
  v_status TEXT;
  v_body JSONB;
BEGIN
  IF p_scope NOT IN ('writing', 'speaking') OR v_clean_id IS NULL THEN
    RAISE EXCEPTION 'Invalid ai_submit_lock arguments' USING ERRCODE = '22023';
  END IF;

  -- Clear expired lock for this key (both stale in_flight after crash/timeout and expired completed cache)
  DELETE FROM public.ai_submit_locks
   WHERE scope = p_scope
     AND user_id = p_user_id
     AND submission_id = v_clean_id
     AND expires_at <= NOW();

  INSERT INTO public.ai_submit_locks (
    scope, user_id, submission_id, status, expires_at, updated_at
  ) VALUES (
    p_scope, p_user_id, v_clean_id, 'in_flight', NOW() + make_interval(secs => v_ttl), NOW()
  )
  ON CONFLICT (scope, user_id, submission_id) DO NOTHING
  RETURNING status INTO v_inserted;

  IF v_inserted IS NOT NULL THEN
    RETURN QUERY SELECT 'acquired'::TEXT, NULL::JSONB;
    RETURN;
  END IF;

  SELECT l.status, l.response_body
    INTO v_status, v_body
    FROM public.ai_submit_locks l
   WHERE l.scope = p_scope
     AND l.user_id = p_user_id
     AND l.submission_id = v_clean_id;

  IF v_status = 'completed' THEN
    RETURN QUERY SELECT 'completed'::TEXT, v_body;
    RETURN;
  END IF;

  RETURN QUERY SELECT 'in_flight'::TEXT, NULL::JSONB;
END;
$$;

CREATE OR REPLACE FUNCTION public.complete_ai_submit_lock(
  p_scope TEXT,
  p_user_id UUID,
  p_submission_id TEXT,
  p_response_body JSONB,
  p_ttl_seconds INT DEFAULT 300
) RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_clean_id TEXT := NULLIF(BTRIM(COALESCE(p_submission_id, '')), '');
  v_ttl INT := GREATEST(30, LEAST(3600, COALESCE(p_ttl_seconds, 300)));
BEGIN
  IF p_scope NOT IN ('writing', 'speaking') OR v_clean_id IS NULL THEN
    RETURN;
  END IF;

  INSERT INTO public.ai_submit_locks (
    scope, user_id, submission_id, status, response_body, expires_at, updated_at
  ) VALUES (
    p_scope, p_user_id, v_clean_id, 'completed', p_response_body, NOW() + make_interval(secs => v_ttl), NOW()
  )
  ON CONFLICT (scope, user_id, submission_id) DO UPDATE
    SET status = 'completed',
        response_body = EXCLUDED.response_body,
        expires_at = EXCLUDED.expires_at,
        updated_at = NOW();
END;
$$;

CREATE OR REPLACE FUNCTION public.release_ai_submit_lock(
  p_scope TEXT,
  p_user_id UUID,
  p_submission_id TEXT
) RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_clean_id TEXT := NULLIF(BTRIM(COALESCE(p_submission_id, '')), '');
BEGIN
  IF v_clean_id IS NULL THEN
    RETURN;
  END IF;

  DELETE FROM public.ai_submit_locks
   WHERE scope = p_scope
     AND user_id = p_user_id
     AND submission_id = v_clean_id
     AND status = 'in_flight';
END;
$$;

REVOKE ALL ON FUNCTION public.claim_ai_submit_lock(TEXT, UUID, TEXT, INT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.complete_ai_submit_lock(TEXT, UUID, TEXT, JSONB, INT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.release_ai_submit_lock(TEXT, UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_ai_submit_lock(TEXT, UUID, TEXT, INT) TO service_role;
GRANT EXECUTE ON FUNCTION public.complete_ai_submit_lock(TEXT, UUID, TEXT, JSONB, INT) TO service_role;
GRANT EXECUTE ON FUNCTION public.release_ai_submit_lock(TEXT, UUID, TEXT) TO service_role;

-- -----------------------------------------------------------------------------
-- 4. POST-005 + POST-049: Filter hide_from_leaderboard, is_locked & duration >= 45
--    in public.daily_exam_leaderboard_public
-- -----------------------------------------------------------------------------
CREATE OR REPLACE VIEW public.daily_exam_leaderboard_public AS
SELECT
  a.id,
  a.daily_exam_id,
  a.display_name,
  a.raw_score,
  a.max_score,
  a.band_score,
  a.duration_seconds,
  a.submitted_at
FROM public.daily_exam_attempts a
JOIN public.profiles p ON p.id = a.user_id
WHERE a.is_completed = TRUE
  AND COALESCE(a.duration_seconds, 0) >= 45
  AND COALESCE(p.hide_from_leaderboard, FALSE) = FALSE
  AND COALESCE(p.is_locked, FALSE) = FALSE;

GRANT SELECT ON public.daily_exam_leaderboard_public TO anon, authenticated, service_role;
