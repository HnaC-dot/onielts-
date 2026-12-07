-- =============================================================================
-- Ôn IELTS — Migration 0015: Harden Editor & Daily Exam RLS Policies
-- Idempotent & non-destructive (safe to run in Supabase SQL Editor).
-- Builds cleanly on migrations 0001–0014.
--
-- What this tightens at the PostgreSQL RLS layer:
--   1. public.daily_exam_attempts: revoke direct learner DELETE so users cannot
--      bypass the Next.js server and wipe today's leaderboard attempt via PostgREST.
--      (Server route DELETE /api/progress uses service_role and preserves today.)
--   2. public.seo_redirects: restrict write access (INSERT/UPDATE/DELETE) to
--      admin only (editors cannot hijack site-wide 301/302 redirects).
--   3. public.ielts_tests, public.blog_posts, public.courses: keep editor
--      SELECT/INSERT/UPDATE editorial workflow intact while restricting DELETE
--      to admin only.
--   4. public.newsletter_subscribers: restrict DELETE to admin only.
--   5. public.admin_audit_logs: revoke direct authenticated/anon INSERT, UPDATE,
--      DELETE (audit entries are written strictly via server service_role).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. DAILY EXAM ATTEMPTS: Prevent direct PostgREST delete-and-retake bypass
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS "daily_attempts_delete_own" ON public.daily_exam_attempts;
DROP POLICY IF EXISTS "daily_attempts_delete_admin_only" ON public.daily_exam_attempts;
CREATE POLICY "daily_attempts_delete_admin_only" ON public.daily_exam_attempts
  FOR DELETE USING (public.is_admin());

REVOKE DELETE ON public.daily_exam_attempts FROM anon;

-- -----------------------------------------------------------------------------
-- 2. SEO REDIRECTS: Admin-only write access (public/proxy SELECT unchanged)
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS "seo_redirects_staff_all" ON public.seo_redirects;
DROP POLICY IF EXISTS "seo_redirects_admin_all" ON public.seo_redirects;
CREATE POLICY "seo_redirects_admin_all" ON public.seo_redirects
  FOR ALL USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- -----------------------------------------------------------------------------
-- 3. IELTS TESTS: Staff can read/create/edit; ONLY Admin can delete
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS "ielts_tests_staff_all" ON public.ielts_tests;
DROP POLICY IF EXISTS "ielts_tests_staff_select" ON public.ielts_tests;
DROP POLICY IF EXISTS "ielts_tests_staff_insert" ON public.ielts_tests;
DROP POLICY IF EXISTS "ielts_tests_staff_update" ON public.ielts_tests;
DROP POLICY IF EXISTS "ielts_tests_admin_delete" ON public.ielts_tests;

CREATE POLICY "ielts_tests_staff_select" ON public.ielts_tests
  FOR SELECT USING (public.is_staff());

CREATE POLICY "ielts_tests_staff_insert" ON public.ielts_tests
  FOR INSERT WITH CHECK (public.is_staff());

CREATE POLICY "ielts_tests_staff_update" ON public.ielts_tests
  FOR UPDATE USING (public.is_staff())
  WITH CHECK (public.is_staff());

CREATE POLICY "ielts_tests_admin_delete" ON public.ielts_tests
  FOR DELETE USING (public.is_admin());

-- -----------------------------------------------------------------------------
-- 4. BLOG POSTS: Staff can read/create/edit; ONLY Admin can delete
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS "blog_posts_staff_all" ON public.blog_posts;
DROP POLICY IF EXISTS "blog_posts_staff_select" ON public.blog_posts;
DROP POLICY IF EXISTS "blog_posts_staff_insert" ON public.blog_posts;
DROP POLICY IF EXISTS "blog_posts_staff_update" ON public.blog_posts;
DROP POLICY IF EXISTS "blog_posts_admin_delete" ON public.blog_posts;

CREATE POLICY "blog_posts_staff_select" ON public.blog_posts
  FOR SELECT USING (public.is_staff());

CREATE POLICY "blog_posts_staff_insert" ON public.blog_posts
  FOR INSERT WITH CHECK (public.is_staff());

CREATE POLICY "blog_posts_staff_update" ON public.blog_posts
  FOR UPDATE USING (public.is_staff())
  WITH CHECK (public.is_staff());

CREATE POLICY "blog_posts_admin_delete" ON public.blog_posts
  FOR DELETE USING (public.is_admin());

-- -----------------------------------------------------------------------------
-- 5. COURSES: Staff can read/create/edit; ONLY Admin can delete
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS "courses_staff_all" ON public.courses;
DROP POLICY IF EXISTS "courses_staff_select" ON public.courses;
DROP POLICY IF EXISTS "courses_staff_insert" ON public.courses;
DROP POLICY IF EXISTS "courses_staff_update" ON public.courses;
DROP POLICY IF EXISTS "courses_admin_delete" ON public.courses;

CREATE POLICY "courses_staff_select" ON public.courses
  FOR SELECT USING (public.is_staff());

CREATE POLICY "courses_staff_insert" ON public.courses
  FOR INSERT WITH CHECK (public.is_staff());

CREATE POLICY "courses_staff_update" ON public.courses
  FOR UPDATE USING (public.is_staff())
  WITH CHECK (public.is_staff());

CREATE POLICY "courses_admin_delete" ON public.courses
  FOR DELETE USING (public.is_admin());

-- -----------------------------------------------------------------------------
-- 6. NEWSLETTER SUBSCRIBERS: ONLY Admin can delete subscribers
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS "newsletter_staff_delete" ON public.newsletter_subscribers;
DROP POLICY IF EXISTS "newsletter_admin_delete" ON public.newsletter_subscribers;
CREATE POLICY "newsletter_admin_delete" ON public.newsletter_subscribers
  FOR DELETE USING (public.is_admin());

-- -----------------------------------------------------------------------------
-- 7. ADMIN AUDIT LOGS: Server service_role write-only (no direct client insert)
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS "audit_logs_staff_insert" ON public.admin_audit_logs;
REVOKE INSERT, UPDATE, DELETE ON public.admin_audit_logs FROM anon, authenticated;
