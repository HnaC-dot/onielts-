-- =============================================================================
-- Ôn IELTS — Migration 0032: Writing & Speaking Submission Idempotency
-- Strictly additive & backward-compatible. Never modifies migrations 0001–0031.
--
-- Fixes MASTER-006:
--   - Adds nullable submission_id TEXT to public.writing_submissions and
--     public.speaking_submissions.
--   - Adds partial unique indexes so retries / double-clicks with the same
--     submission_id cannot duplicate rows or burn AI quota twice.
--   - Writing uses (user_id, submission_id, task_type) so paired Task 1 + Task 2
--     in the same full-test submission share one submission_id deterministically.
-- =============================================================================

ALTER TABLE public.writing_submissions
  ADD COLUMN IF NOT EXISTS submission_id TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_writing_submissions_user_submission_task
  ON public.writing_submissions (user_id, submission_id, task_type)
  WHERE submission_id IS NOT NULL;

ALTER TABLE public.speaking_submissions
  ADD COLUMN IF NOT EXISTS submission_id TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_speaking_submissions_user_submission
  ON public.speaking_submissions (user_id, submission_id)
  WHERE submission_id IS NOT NULL;
