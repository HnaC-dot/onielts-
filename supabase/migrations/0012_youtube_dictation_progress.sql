-- =============================================================================
-- Ôn IELTS — Migration 0012: YouTube Dictation Progress
-- Strictly additive & idempotent. Never modifies migrations 0001–0011.
-- Stores per-user YouTube Dictation progress (current sentence index,
-- completed sentence indices, and per-sentence notes) keyed by (user_id, video_id).
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.youtube_dictation_progress (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  video_id TEXT NOT NULL CHECK (char_length(video_id) BETWEEN 6 AND 32),
  video_title TEXT NOT NULL DEFAULT '',
  channel_name TEXT NOT NULL DEFAULT '',
  current_index INT NOT NULL DEFAULT 0 CHECK (current_index >= 0 AND current_index <= 10000),
  completed_indices INT[] NOT NULL DEFAULT '{}'::int[],
  notes JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, video_id)
);

CREATE INDEX IF NOT EXISTS idx_youtube_dictation_progress_user_updated
  ON public.youtube_dictation_progress (user_id, updated_at DESC);

DROP TRIGGER IF EXISTS trg_youtube_dictation_progress_updated_at ON public.youtube_dictation_progress;
CREATE TRIGGER trg_youtube_dictation_progress_updated_at
  BEFORE UPDATE ON public.youtube_dictation_progress
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

ALTER TABLE public.youtube_dictation_progress ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "youtube_dictation_progress_owner_all" ON public.youtube_dictation_progress;
CREATE POLICY "youtube_dictation_progress_owner_all"
  ON public.youtube_dictation_progress
  FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);
