-- =============================================================================
-- Migration 0037: Partial Composite Indexes for Public Leaderboard (MASTER-083)
-- =============================================================================
-- Accelerates /leaderboard queries without full-table scans on profiles or
-- daily_exam_attempts, keeping index footprint minimal on Supabase Free (500 MB).
-- Requires migration 0036 (`profiles.hide_from_leaderboard`).
-- =============================================================================

CREATE INDEX IF NOT EXISTS idx_profiles_leaderboard_streak
  ON public.profiles (streak_count DESC, current_band DESC NULLS LAST, id)
  WHERE is_locked = FALSE
    AND hide_from_leaderboard = FALSE
    AND streak_count > 0;

CREATE INDEX IF NOT EXISTS idx_daily_exam_attempts_public_board
  ON public.daily_exam_attempts (daily_exam_id, raw_score DESC, duration_seconds ASC)
  WHERE is_completed = TRUE
    AND duration_seconds >= 45;
