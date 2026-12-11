ALTER TABLE public.test_attempts ADD COLUMN IF NOT EXISTS submission_id text;
ALTER TABLE public.test_attempts ADD COLUMN IF NOT EXISTS submission_result jsonb;
CREATE UNIQUE INDEX IF NOT EXISTS test_attempts_user_submission_key
  ON public.test_attempts (user_id, submission_id);

ALTER TABLE public.test_session_drafts
  ADD COLUMN IF NOT EXISTS revision integer NOT NULL DEFAULT 1;

CREATE OR REPLACE FUNCTION public.save_objective_exam_submission(
  p_user_id uuid, p_test_id uuid, p_submission_id text, p_result jsonb,
  p_answers jsonb, p_duration_seconds integer
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_attempt public.test_attempts%ROWTYPE;
  v_skill text;
BEGIN
  SELECT skill INTO v_skill FROM public.ielts_tests WHERE id = p_test_id;
  IF NOT FOUND OR v_skill NOT IN ('reading', 'listening')
    OR NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_user_id AND NOT is_locked) THEN
    RAISE EXCEPTION 'Invalid test or learner';
  END IF;

  INSERT INTO public.test_attempts (
    user_id, test_id, skill, answers, raw_score, max_score, band_score,
    breakdown_by_type, duration_seconds, submission_id, submission_result
  ) VALUES (
    p_user_id, p_test_id, v_skill, p_answers,
    (p_result->>'rawScore')::integer, (p_result->>'maxScore')::integer,
    coalesce((p_result->>'bandScore')::numeric, 0), p_result->'breakdownByType',
    p_duration_seconds, p_submission_id, p_result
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

REVOKE ALL ON FUNCTION public.save_objective_exam_submission(uuid,uuid,text,jsonb,jsonb,integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_objective_exam_submission(uuid,uuid,text,jsonb,jsonb,integer) TO service_role;
