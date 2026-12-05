-- =============================================================================
-- Migration 0014: Final Production Hardening — RLS, Financial Ledger Integrity,
--                 Scaling SQL RPCs & Cron Operational Support
-- Idempotent & non-destructive. Builds cleanly on migrations 0001–0013.
-- =============================================================================

-- 1. Revoke remaining direct client INSERT policies on billing & AI usage logs
DROP POLICY IF EXISTS "orders_insert_own_pending" ON public.orders;
DROP POLICY IF EXISTS "ai_usage_insert_own_or_admin" ON public.ai_usage_logs;
REVOKE INSERT, UPDATE, DELETE ON public.orders FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.ai_usage_logs FROM anon, authenticated;

-- 2. Preserve financial order ledger when a user account is deleted
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS buyer_email TEXT;

ALTER TABLE public.orders
  ALTER COLUMN user_id DROP NOT NULL;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.table_constraints
    WHERE table_schema = 'public'
      AND table_name = 'orders'
      AND constraint_name = 'orders_user_id_fkey'
  ) THEN
    ALTER TABLE public.orders DROP CONSTRAINT orders_user_id_fkey;
  END IF;
  ALTER TABLE public.orders
    ADD CONSTRAINT orders_user_id_fkey
    FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE SET NULL;
END $$;

-- 3. Case-insensitive uniqueness on promo codes
CREATE UNIQUE INDEX IF NOT EXISTS idx_promo_codes_code_upper_unique
  ON public.promo_codes (UPPER(code));

-- 4. Scheduled Blog Posts RLS (allow due scheduled posts even before cron promotes them)
DROP POLICY IF EXISTS "blog_posts_public_published" ON public.blog_posts;
CREATE POLICY "blog_posts_public_published"
  ON public.blog_posts
  FOR SELECT
  USING (
    (
      is_published = TRUE
      AND COALESCE(status, 'published') <> 'draft'
      AND (scheduled_at IS NULL OR scheduled_at <= NOW())
    )
    OR (
      status = 'scheduled'
      AND scheduled_at IS NOT NULL
      AND scheduled_at <= NOW()
    )
    OR public.is_staff()
  );

-- 5. Cron operational column & partial indexes
CREATE INDEX IF NOT EXISTS idx_blog_posts_scheduled_due
  ON public.blog_posts (scheduled_at)
  WHERE status = 'scheduled' AND is_published = FALSE;

CREATE INDEX IF NOT EXISTS idx_orders_pending_created_at
  ON public.orders (created_at)
  WHERE status = 'pending';

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS premium_reminder_sent_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_profiles_premium_expiry_active
  ON public.profiles (premium_expires_at)
  WHERE premium_expires_at IS NOT NULL AND COALESCE(is_locked, FALSE) = FALSE;

-- 6. Scaling SQL RPC: Exact daily AI spend circuit-breaker (avoids 1,000-row PostgREST cap)
CREATE OR REPLACE FUNCTION public.get_daily_ai_spend_usd(p_since TIMESTAMPTZ)
RETURNS NUMERIC
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(SUM(estimated_cost_usd), 0)::NUMERIC(12, 6)
  FROM public.ai_usage_logs
  WHERE created_at >= p_since;
$$;

REVOKE ALL ON FUNCTION public.get_daily_ai_spend_usd(TIMESTAMPTZ)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_daily_ai_spend_usd(TIMESTAMPTZ)
  TO service_role;

-- 7. Scaling SQL RPC: Exact Admin Dashboard aggregates across 10,000+ rows
CREATE OR REPLACE FUNCTION public.get_admin_dashboard_aggregates()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_result JSONB;
BEGIN
  SELECT jsonb_build_object(
    'totalUsers', (SELECT COUNT(*)::INT FROM public.profiles),
    'activePremiumUsers', (
      SELECT COUNT(*)::INT FROM public.profiles
      WHERE role = 'learner'
        AND premium_expires_at IS NOT NULL
        AND premium_expires_at > NOW()
        AND COALESCE(is_locked, FALSE) = FALSE
    ),
    'totalOrders', (SELECT COUNT(*)::INT FROM public.orders),
    'paidOrders', (SELECT COUNT(*)::INT FROM public.orders WHERE status = 'paid'),
    'totalRevenueVnd', (
      SELECT COALESCE(SUM(amount_vnd), 0)::BIGINT FROM public.orders WHERE status = 'paid'
    ),
    'totalTests', (SELECT COUNT(*)::INT FROM public.ielts_tests),
    'publishedTests', (SELECT COUNT(*)::INT FROM public.ielts_tests WHERE is_published = TRUE),
    'totalBlogPosts', (SELECT COUNT(*)::INT FROM public.blog_posts),
    'publishedBlogPosts', (SELECT COUNT(*)::INT FROM public.blog_posts WHERE is_published = TRUE)
  ) INTO v_result;
  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.get_admin_dashboard_aggregates()
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_admin_dashboard_aggregates()
  TO service_role;
