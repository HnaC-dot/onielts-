-- =============================================================================
-- Ôn IELTS — Migration 0030: Expand VocabLoop Mastery & Exercises to 4 Levels
-- Strictly additive & idempotent. Never modifies migrations 0001–0029.
--
-- Level 1: Quick Recognition (MCQ)
-- Level 2: Context Cloze
-- Level 3: Speed Recall (8s)
-- Level 4: Short Sentence Production
-- =============================================================================

-- 1. Expand public.flashcards.mastery_level check constraint to 1..4
ALTER TABLE public.flashcards
  DROP CONSTRAINT IF EXISTS flashcards_mastery_level_check;

ALTER TABLE public.flashcards
  ADD CONSTRAINT flashcards_mastery_level_check
  CHECK (mastery_level BETWEEN 1 AND 4);

-- 2. Expand public.flashcard_review_logs.exercise_level check constraint to 1..4
DO $$
DECLARE
  v_con RECORD;
BEGIN
  FOR v_con IN
    SELECT conname
      FROM pg_constraint
     WHERE conrelid = 'public.flashcard_review_logs'::regclass
       AND contype = 'c'
       AND pg_get_constraintdef(oid) ILIKE '%exercise_level%'
  LOOP
    EXECUTE format('ALTER TABLE public.flashcard_review_logs DROP CONSTRAINT IF EXISTS %I', v_con.conname);
  END LOOP;
END;
$$;

ALTER TABLE public.flashcard_review_logs
  ADD CONSTRAINT flashcard_review_logs_exercise_level_check
  CHECK (exercise_level BETWEEN 1 AND 4);

-- 3. Update atomic RPC submit_vocabloop_review to accept levels 1..4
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
  p_ease_factor NUMERIC(4,2) DEFAULT NULL
) RETURNS TABLE (
  card_id UUID,
  current_streak INT,
  longest_streak INT,
  streak_shields SMALLINT,
  total_xp INT,
  daily_goal SMALLINT,
  last_study_date DATE,
  shield_used BOOLEAN
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_today DATE := (NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date;
  v_existing_card UUID;
  v_cur_streak INT := 0;
  v_long_streak INT := 0;
  v_shields SMALLINT := 2;
  v_xp INT := 0;
  v_goal SMALLINT := 12;
  v_last_date DATE := NULL;
  v_shield_used BOOLEAN := FALSE;
  v_safe_xp INT := GREATEST(0, LEAST(50, COALESCE(p_xp_delta, 10)));
BEGIN
  IF auth.uid() IS NULL OR auth.uid() <> p_user_id THEN
    RAISE EXCEPTION 'Forbidden: caller does not match p_user_id' USING ERRCODE = '42501';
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

  SELECT f.id INTO v_existing_card
    FROM public.flashcards f
   WHERE f.id = p_card_id
     AND f.user_id = p_user_id
     FOR UPDATE;

  IF v_existing_card IS NULL THEN
    RAISE EXCEPTION 'Flashcard not found or not owned by user' USING ERRCODE = 'P0002';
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
    reviewed_at
  ) VALUES (
    p_user_id,
    p_card_id,
    p_rating,
    p_exercise_level,
    GREATEST(0, COALESCE(p_response_ms, 0)),
    COALESCE(p_used_hint, FALSE),
    NOW()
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
    v_shield_used := FALSE;
  ELSIF v_last_date = v_today THEN
    v_shield_used := FALSE;
  ELSIF v_last_date = v_today - 1 THEN
    v_cur_streak := GREATEST(1, v_cur_streak + 1);
    v_shield_used := FALSE;
  ELSIF v_last_date = v_today - 2 AND v_shields > 0 THEN
    v_cur_streak := GREATEST(1, v_cur_streak + 1);
    v_shields := v_shields - 1;
    v_shield_used := TRUE;
  ELSIF v_last_date < v_today THEN
    v_cur_streak := 1;
    v_shield_used := FALSE;
  END IF;

  v_long_streak := GREATEST(v_long_streak, v_cur_streak);
  v_xp := v_xp + v_safe_xp;
  v_last_date := GREATEST(COALESCE(v_last_date, v_today), v_today);

  UPDATE public.user_vocab_stats
     SET current_streak = v_cur_streak,
         longest_streak = v_long_streak,
         streak_shields = v_shields,
         total_xp = v_xp,
         last_study_date = v_last_date,
         updated_at = NOW()
   WHERE user_id = p_user_id;

  UPDATE public.profiles
     SET streak_count = CASE
           WHEN last_active_date = v_today THEN GREATEST(streak_count, v_cur_streak)
           WHEN last_active_date = v_today - 1 THEN GREATEST(streak_count + 1, v_cur_streak)
           ELSE GREATEST(1, v_cur_streak)
         END,
         last_active_date = v_today
   WHERE id = p_user_id
     AND (last_active_date IS NULL OR last_active_date <= v_today);

  RETURN QUERY
  SELECT
    p_card_id,
    v_cur_streak,
    v_long_streak,
    v_shields,
    v_xp,
    v_goal,
    v_last_date,
    v_shield_used;
END;
$$;

REVOKE ALL ON FUNCTION public.submit_vocabloop_review(
  UUID, UUID, SMALLINT, SMALLINT, INT, BOOLEAN,
  SMALLINT, REAL, REAL, INT, INT, INT,
  TIMESTAMPTZ, SMALLINT, INT, NUMERIC
) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.submit_vocabloop_review(
  UUID, UUID, SMALLINT, SMALLINT, INT, BOOLEAN,
  SMALLINT, REAL, REAL, INT, INT, INT,
  TIMESTAMPTZ, SMALLINT, INT, NUMERIC
) TO authenticated, service_role;
