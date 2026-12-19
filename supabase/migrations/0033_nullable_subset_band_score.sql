-- =============================================================================
-- Ôn IELTS — Migration 0033: Nullable Subset Band Score & Section Durations
-- Strictly additive & backward-compatible. Never modifies migrations 0001–0032.
--
-- Fixes MASTER-011 (and MASTER-106 RPC section_durations):
--   - Allows public.test_attempts.band_score to store NULL for subset practice
--     attempts (< 40 questions), clearly distinguishing NULL (unscored subset)
--     from 0.0 (completed 40-question full test with 0 correct answers).
--   - Backfills legacy <40-question rows that stored 0.0 to NULL.
--   - Updates save_objective_exam_submission to store NULL when maxScore < 40
--     and to persist section_durations JSONB.
-- =============================================================================

ALTER TABLE public.test_attempts
  ALTER COLUMN band_score DROP NOT NULL,
  ALTER COLUMN band_score DROP DEFAULT;

UPDATE public.test_attempts
   SET band_score = NULL
 WHERE max_score < 40
   AND band_score = 0;

CREATE OR REPLACE FUNCTION public.save_objective_exam_submission(
  p_user_id uuid, p_test_id uuid, p_submission_id text, p_result jsonb,
  p_answers jsonb, p_duration_seconds integer
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_attempt public.test_attempts%ROWTYPE;
  v_skill text;
  v_max_score integer := COALESCE((p_result->>'maxScore')::integer, 0);
  v_band_score numeric := CASE
    WHEN v_max_score >= 40 AND p_result ? 'bandScore' AND jsonb_typeof(p_result->'bandScore') = 'number'
      THEN (p_result->>'bandScore')::numeric
    ELSE NULL
  END;
  v_section_durations jsonb := CASE
    WHEN p_result ? 'sectionDurations' AND jsonb_typeof(p_result->'sectionDurations') = 'object'
      THEN p_result->'sectionDurations'
    ELSE '{}'::jsonb
  END;
BEGIN
  SELECT skill INTO v_skill FROM public.ielts_tests WHERE id = p_test_id;
  IF NOT FOUND OR v_skill NOT IN ('reading', 'listening')
    OR NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_user_id AND NOT COALESCE(is_locked, FALSE)) THEN
    RAISE EXCEPTION 'Invalid test or learner';
  END IF;

  INSERT INTO public.test_attempts (
    user_id, test_id, skill, answers, raw_score, max_score, band_score,
    breakdown_by_type, duration_seconds, section_durations, submission_id, submission_result
  ) VALUES (
    p_user_id, p_test_id, v_skill, p_answers,
    (p_result->>'rawScore')::integer, v_max_score,
    v_band_score, p_result->'breakdownByType',
    p_duration_seconds, v_section_durations, p_submission_id, p_result
  )
  ON CONFLICT (user_id, submission_id) DO NOTHING RETURNING * INTO v_attempt;

  IF NOT FOUND THEN
    SELECT * INTO STRICT v_attempt FROM public.test_attempts
      WHERE user_id = p_user_id AND submission_id = p_submission_id;
    IF v_attempt.test_id IS DISTINCT FROM p_test_id THEN
      RAISE EXCEPTION 'Submission identifier is already in use' USING ERRCODE = '23505';
    END IF;
    RETURN jsonb_build_object('attempt', to_jsonb(v_attempt), 'inserted', false);
  END IF;

  INSERT INTO public.test_attempt_answers (
    attempt_id, user_id, test_id, skill, question_id, question_number,
    question_type, user_answer, is_correct
  )
  SELECT v_attempt.id, p_user_id, p_test_id, v_skill,
    detail."questionId", detail.number, detail.type,
    left(coalesce(detail."userAnswer", ''), 500), detail."isCorrect"
  FROM jsonb_to_recordset(p_result->'details') AS detail(
    "questionId" text, number integer, type text, "userAnswer" text, "isCorrect" boolean
  );

  RETURN jsonb_build_object('attempt', to_jsonb(v_attempt), 'inserted', true);
END;
$$;

REVOKE ALL ON FUNCTION public.save_objective_exam_submission(uuid,uuid,text,jsonb,jsonb,integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_objective_exam_submission(uuid,uuid,text,jsonb,jsonb,integer)
  TO service_role;
