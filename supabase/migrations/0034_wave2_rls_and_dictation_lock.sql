-- ============================================================================
-- Migration 0034: Wave 2 WP-2A RLS Hardening & YouTube Dictation Revision Lock
-- Covers: MASTER-018, MASTER-019, MASTER-022
-- Additive & backward-compatible (server code uses service_role / RPCs).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. MASTER-018: Lock email, premium_reminder_sent_at & is_locked on profiles
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "profiles_update_own_safe" ON public.profiles;
CREATE POLICY "profiles_update_own_safe" ON public.profiles
  FOR UPDATE
  USING (
    public.is_admin()
    OR auth.uid() = id
  )
  WITH CHECK (
    public.is_admin()
    OR (
      auth.uid() = id
      AND NOT is_locked
      AND email IS NOT DISTINCT FROM (SELECT p.email FROM public.profiles p WHERE p.id = auth.uid())
      AND premium_reminder_sent_at IS NOT DISTINCT FROM (SELECT p.premium_reminder_sent_at FROM public.profiles p WHERE p.id = auth.uid())
      AND role IS NOT DISTINCT FROM (SELECT p.role FROM public.profiles p WHERE p.id = auth.uid())
      AND is_locked IS NOT DISTINCT FROM (SELECT p.is_locked FROM public.profiles p WHERE p.id = auth.uid())
      AND premium_expires_at IS NOT DISTINCT FROM (SELECT p.premium_expires_at FROM public.profiles p WHERE p.id = auth.uid())
      AND streak_count IS NOT DISTINCT FROM (SELECT p.streak_count FROM public.profiles p WHERE p.id = auth.uid())
      AND last_active_date IS NOT DISTINCT FROM (SELECT p.last_active_date FROM public.profiles p WHERE p.id = auth.uid())
      AND email_verified IS NOT DISTINCT FROM (SELECT p.email_verified FROM public.profiles p WHERE p.id = auth.uid())
      AND referred_by IS NOT DISTINCT FROM (SELECT p.referred_by FROM public.profiles p WHERE p.id = auth.uid())
      AND referral_code IS NOT DISTINCT FROM (SELECT p.referral_code FROM public.profiles p WHERE p.id = auth.uid())
    )
  );

-- ----------------------------------------------------------------------------
-- 2. MASTER-019: Revoke direct PostgREST INSERT/UPDATE on 4 submission tables
--    All valid writes go through server-side service_role / SECURITY DEFINER RPC.
-- ----------------------------------------------------------------------------
REVOKE INSERT, UPDATE ON TABLE public.test_attempts FROM authenticated;
REVOKE INSERT, UPDATE ON TABLE public.test_attempt_answers FROM authenticated;
REVOKE INSERT, UPDATE ON TABLE public.writing_submissions FROM authenticated;
REVOKE INSERT, UPDATE ON TABLE public.speaking_submissions FROM authenticated;

DROP POLICY IF EXISTS "test_attempts_insert_own" ON public.test_attempts;
DROP POLICY IF EXISTS "test_attempts_update_own" ON public.test_attempts;
DROP POLICY IF EXISTS "test_attempt_answers_insert_own" ON public.test_attempt_answers;
DROP POLICY IF EXISTS "test_attempt_answers_update_own" ON public.test_attempt_answers;
DROP POLICY IF EXISTS "writing_submissions_insert_own" ON public.writing_submissions;
DROP POLICY IF EXISTS "writing_submissions_update_own" ON public.writing_submissions;
DROP POLICY IF EXISTS "speaking_submissions_insert_own" ON public.speaking_submissions;
DROP POLICY IF EXISTS "speaking_submissions_update_own" ON public.speaking_submissions;

-- ----------------------------------------------------------------------------
-- 3. MASTER-022: Add revision column to youtube_dictation_progress for 2-tab safety
-- ----------------------------------------------------------------------------
ALTER TABLE public.youtube_dictation_progress
  ADD COLUMN IF NOT EXISTS revision INTEGER NOT NULL DEFAULT 1;
