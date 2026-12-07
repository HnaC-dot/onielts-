-- =============================================================================
-- Ôn IELTS — Migration 0016: IELTS Writing Task 2 Strategy Guide & Model Cache
-- Idempotent & non-destructive (safe to run in Supabase SQL Editor).
--
-- Caches DeepSeek-generated Band 8.0–8.5 Task 2 breakdowns & model essays keyed
-- by test slug / prompt ID so repeated views never call DeepSeek again.
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.writing_task2_guides (
  slug TEXT PRIMARY KEY,
  prompt_text TEXT NOT NULL,
  guide_json JSONB NOT NULL,
  model TEXT NOT NULL DEFAULT 'deepseek-chat',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_writing_task2_guides_updated_at
  ON public.writing_task2_guides (updated_at DESC);

ALTER TABLE public.writing_task2_guides ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "writing_task2_guides_select_authenticated" ON public.writing_task2_guides;
CREATE POLICY "writing_task2_guides_select_authenticated" ON public.writing_task2_guides
  FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS "writing_task2_guides_admin_write" ON public.writing_task2_guides;
CREATE POLICY "writing_task2_guides_admin_write" ON public.writing_task2_guides
  FOR ALL USING (public.is_admin())
  WITH CHECK (public.is_admin());

REVOKE INSERT, UPDATE, DELETE ON public.writing_task2_guides FROM anon, authenticated;
GRANT SELECT ON public.writing_task2_guides TO authenticated;
