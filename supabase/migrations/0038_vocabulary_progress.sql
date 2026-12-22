-- =============================================================================
-- Ôn IELTS — Migration 0038: Vocabulary Progress Cloud Sync
-- Strictly additive & idempotent. Never modifies migrations 0001–0037.
-- Stores compact per-user Reading Vocabulary progress (1 row / user, ~1-2 KB)
-- for cross-device sync (saved words, saved decks, known words, streak days,
-- recent lesson, and recent quiz scores).
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.vocabulary_progress (
  user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  progress JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS trg_vocabulary_progress_updated_at ON public.vocabulary_progress;
CREATE TRIGGER trg_vocabulary_progress_updated_at
  BEFORE UPDATE ON public.vocabulary_progress
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

ALTER TABLE public.vocabulary_progress ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "vocabulary_progress_owner_all" ON public.vocabulary_progress;
CREATE POLICY "vocabulary_progress_owner_all"
  ON public.vocabulary_progress
  FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

REVOKE ALL ON public.vocabulary_progress FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.vocabulary_progress TO authenticated;
GRANT ALL ON public.vocabulary_progress TO service_role;
