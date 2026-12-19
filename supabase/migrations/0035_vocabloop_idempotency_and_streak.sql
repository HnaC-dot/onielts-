-- ============================================================================
-- Migration 0035: Wave 2 WP-2E VocabLoop Review Idempotency & Due-Card XP Guard
-- Covers: MASTER-040, MASTER-041
-- ============================================================================

ALTER TABLE public.flashcard_review_logs
  ADD COLUMN IF NOT EXISTS review_event_id TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_flashcard_review_logs_user_event
  ON public.flashcard_review_logs (user_id, review_event_id)
  WHERE review_event_id IS NOT NULL;

DROP FUNCTION IF EXISTS public.submit_vocabloop_review(
  UUID, UUID, SMALLINT, SMALLINT, INT, BOOLEAN, SMALLINT, REAL, REAL, INT, INT, INT, TIMESTAMPTZ, SMALLINT, INT, NUMERIC
);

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
  v_existing_log UUID;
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

  -- Idempotency replay check (MASTER-041): if this review_event_id was already recorded,
  -- return current stats without double-awarding XP or re-advancing FSRS intervals.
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

  SELECT f.id, f.last_review_at, f.next_review_at
    INTO v_existing_card, v_prev_last_review, v_prev_next_review
    FROM public.flashcards f
   WHERE f.id = p_card_id
     AND f.user_id = p_user_id
     FOR UPDATE;

  IF v_existing_card IS NULL THEN
    RAISE EXCEPTION 'Flashcard not found or not owned by user' USING ERRCODE = 'P0002';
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
  );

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
  ELSIF v_last_date = (v_today - INTERVAL '1 day')::date THEN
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

  -- Sync global profile streak accurately (never keep an expired stale streak)
  UPDATE public.profiles
     SET streak_count = v_cur_streak,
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
