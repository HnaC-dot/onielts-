-- Performance indexes for hot catalog queries identified in pg_stat_statements
-- and explicit execute privilege hardening on admin_grant_premium_atomic.

CREATE INDEX IF NOT EXISTS idx_ielts_tests_published_skill_created
  ON public.ielts_tests (is_published, skill, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_ielts_tests_skill_published_title
  ON public.ielts_tests (skill, is_published, title_en, slug);

CREATE INDEX IF NOT EXISTS idx_learn_videos_published_created
  ON public.learn_videos (is_published, created_at DESC);

REVOKE ALL ON FUNCTION public.admin_grant_premium_atomic(uuid, integer, text, boolean)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_grant_premium_atomic(uuid, integer, text, boolean)
  TO service_role;
