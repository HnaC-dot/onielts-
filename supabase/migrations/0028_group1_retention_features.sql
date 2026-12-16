-- =============================================================================
-- Ôn IELTS — Migration 0028: Group 1 Learner Retention Features
-- Strictly additive & idempotent. Never modifies migrations 0001–0027.
--
-- 1. Personalized Daily Study Plan preferences on public.profiles
-- 2. Mistake Notebook & Wrong-Question Mastery table (public.user_mistake_mastery)
--    with owner-only RLS and explicit SQL grants (authenticated + service_role).
-- 3. Per-section pacing storage (section_durations JSONB) on public.test_attempts.
-- =============================================================================

-- 1. Study Plan & Onboarding preferences on profiles
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS target_exam_date DATE NULL,
  ADD COLUMN IF NOT EXISTS daily_study_minutes INT NOT NULL DEFAULT 45,
  ADD COLUMN IF NOT EXISTS study_plan_onboarded_at TIMESTAMPTZ NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
      FROM pg_constraint
     WHERE conname = 'profiles_daily_study_minutes_check'
       AND conrelid = 'public.profiles'::regclass
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_daily_study_minutes_check
      CHECK (daily_study_minutes BETWEEN 15 AND 240);
  END IF;
END;
$$;

-- 2. Mistake Notebook & Wrong-Question Mastery tracking
CREATE TABLE IF NOT EXISTS public.user_mistake_mastery (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  test_id UUID NOT NULL REFERENCES public.ielts_tests(id) ON DELETE CASCADE,
  question_id TEXT NOT NULL,
  question_number INT NOT NULL,
  skill TEXT NOT NULL CHECK (skill IN ('reading', 'listening')),
  question_type TEXT NOT NULL,
  consecutive_correct INT NOT NULL DEFAULT 0,
  wrong_count INT NOT NULL DEFAULT 1,
  last_user_answer TEXT NOT NULL DEFAULT '',
  last_practiced_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  mastered_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, test_id, question_id)
);

CREATE INDEX IF NOT EXISTS idx_mistake_mastery_user_status
  ON public.user_mistake_mastery(user_id, mastered_at, last_practiced_at DESC);

CREATE INDEX IF NOT EXISTS idx_mistake_mastery_user_skill
  ON public.user_mistake_mastery(user_id, skill);

ALTER TABLE public.user_mistake_mastery ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "user_mistake_mastery_own_or_admin" ON public.user_mistake_mastery;
CREATE POLICY "user_mistake_mastery_own_or_admin" ON public.user_mistake_mastery
  FOR ALL USING (auth.uid() = user_id OR public.is_admin())
  WITH CHECK (auth.uid() = user_id OR public.is_admin());

REVOKE ALL ON public.user_mistake_mastery FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_mistake_mastery TO authenticated;
GRANT ALL ON public.user_mistake_mastery TO service_role;

-- 3. Per-Passage / Part pacing analytics on test_attempts
ALTER TABLE public.test_attempts
  ADD COLUMN IF NOT EXISTS section_durations JSONB NOT NULL DEFAULT '{}'::jsonb;
