-- =============================================================================
-- Ôn IELTS — Migration 0031: Wave 1 P0 Security, RLS & Payment Hardening
-- Strictly additive & backward-compatible. Never modifies migrations 0001–0030.
--
-- Fixes:
--   - MASTER-002: Enforce RESTRICTIVE active_account_required on 0028–0030 tables,
--     revoke direct authenticated writes on user_vocab_stats, check NOT is_locked
--     in submit_vocabloop_review and restrict RPC execution to service_role.
--   - MASTER-005: Isolate webhook_event_id by order_code in fulfill_paid_order_atomic
--     (return 409 without leaking another user's premium_expires_at on mismatch).
--   - MASTER-131: Filter cached=FALSE & status='completed' in get_daily_ai_spend_usd
--     and normalize promo_code casing in create_or_reuse_checkout_order.
-- =============================================================================

-- 1. RESTRICTIVE active_account_required for tables introduced in migrations 0028–0030
DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'user_mistake_mastery',
    'flashcard_review_logs',
    'user_vocab_stats'
  ] LOOP
    EXECUTE format('DROP POLICY IF EXISTS active_account_required ON public.%I', tbl);
    EXECUTE format(
      'CREATE POLICY active_account_required ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING ((SELECT public.current_account_is_active())) WITH CHECK ((SELECT public.current_account_is_active()))',
      tbl
    );
  END LOOP;
END;
$$;

-- 2. Lock down direct client writes on server-managed public.user_vocab_stats
DROP POLICY IF EXISTS "user_vocab_stats_own_or_admin" ON public.user_vocab_stats;
DROP POLICY IF EXISTS "user_vocab_stats_select_own_or_admin" ON public.user_vocab_stats;
CREATE POLICY "user_vocab_stats_select_own_or_admin" ON public.user_vocab_stats
  FOR SELECT USING (auth.uid() = user_id OR public.is_admin());

REVOKE INSERT, UPDATE, DELETE ON public.user_vocab_stats FROM authenticated;
GRANT SELECT ON public.user_vocab_stats TO authenticated;

-- 3. Harden submit_vocabloop_review: enforce NOT is_locked & restrict execution to service_role
CREATE OR REPLACE FUNCTION public.submit_vocabloop_review(
  p_user_id UUID,
  p_card_id UUID,
  p_rating SMALLINT,
  p_exercise_level SMALLINT,
  p_response_ms INT,
  p_used_hint BOOLEAN,
  p_fsrs_state SMALLINT,
  p_fsrs_stability REAL,
  p_fsrs_difficulty REAL,
  p_fsrs_elapsed_days INT,
  p_fsrs_scheduled_days INT,
  p_fsrs_lapses INT,
  p_next_review_at TIMESTAMPTZ,
  p_mastery_level SMALLINT,
  p_xp_delta INT DEFAULT 10,
  p_ease_factor NUMERIC(4,2) DEFAULT NULL
) RETURNS TABLE (
  card_id UUID,
  current_streak INT,
  longest_streak INT,
  streak_shields SMALLINT,
  total_xp INT,
  daily_goal SMALLINT,
  last_study_date DATE,
  shield_used BOOLEAN
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_today DATE := (NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date;
  v_existing_card UUID;
  v_cur_streak INT := 0;
  v_long_streak INT := 0;
  v_shields SMALLINT := 2;
  v_xp INT := 0;
  v_goal SMALLINT := 12;
  v_last_date DATE := NULL;
  v_shield_used BOOLEAN := FALSE;
  v_safe_xp INT := GREATEST(0, LEAST(50, COALESCE(p_xp_delta, 10)));
BEGIN
  IF COALESCE(auth.role(), current_user) <> 'service_role'
     AND (auth.uid() IS NULL OR auth.uid() <> p_user_id) THEN
    RAISE EXCEPTION 'Forbidden: caller does not match p_user_id' USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (
    SELECT 1
      FROM public.profiles
     WHERE id = p_user_id
       AND NOT COALESCE(is_locked, FALSE)
  ) THEN
    RAISE EXCEPTION 'Forbidden: account is locked or missing' USING ERRCODE = '42501';
  END IF;

  IF p_rating NOT BETWEEN 1 AND 4 THEN
    RAISE EXCEPTION 'Invalid FSRS rating' USING ERRCODE = '22023';
  END IF;
  IF p_exercise_level NOT BETWEEN 1 AND 4 THEN
    RAISE EXCEPTION 'Invalid exercise_level' USING ERRCODE = '22023';
  END IF;
  IF p_mastery_level NOT BETWEEN 1 AND 4 THEN
    RAISE EXCEPTION 'Invalid mastery_level' USING ERRCODE = '22023';
  END IF;
  IF p_fsrs_state NOT BETWEEN 0 AND 3 THEN
    RAISE EXCEPTION 'Invalid fsrs_state' USING ERRCODE = '22023';
  END IF;

  SELECT f.id INTO v_existing_card
    FROM public.flashcards f
   WHERE f.id = p_card_id
     AND f.user_id = p_user_id
     FOR UPDATE;

  IF v_existing_card IS NULL THEN
    RAISE EXCEPTION 'Flashcard not found or not owned by user' USING ERRCODE = 'P0002';
  END IF;

  UPDATE public.flashcards
     SET fsrs_state = p_fsrs_state,
         fsrs_stability = GREATEST(0, COALESCE(p_fsrs_stability, 0)),
         fsrs_difficulty = GREATEST(0, COALESCE(p_fsrs_difficulty, 0)),
         fsrs_elapsed_days = GREATEST(0, COALESCE(p_fsrs_elapsed_days, 0)),
         fsrs_scheduled_days = GREATEST(0, COALESCE(p_fsrs_scheduled_days, 0)),
         fsrs_lapses = GREATEST(0, COALESCE(p_fsrs_lapses, 0)),
         last_review_at = NOW(),
         next_review_at = p_next_review_at,
         mastery_level = p_mastery_level,
         interval_days = GREATEST(0, COALESCE(p_fsrs_scheduled_days, 0)),
         repetitions = CASE
           WHEN p_rating = 1 THEN 0
           ELSE GREATEST(0, repetitions) + 1
         END,
         ease_factor = COALESCE(p_ease_factor, ease_factor)
   WHERE id = p_card_id
     AND user_id = p_user_id;

  INSERT INTO public.flashcard_review_logs (
    user_id,
    card_id,
    rating,
    exercise_level,
    response_ms,
    used_hint,
    reviewed_at
  ) VALUES (
    p_user_id,
    p_card_id,
    p_rating,
    p_exercise_level,
    GREATEST(0, COALESCE(p_response_ms, 0)),
    COALESCE(p_used_hint, FALSE),
    NOW()
  );

  INSERT INTO public.user_vocab_stats (user_id)
  VALUES (p_user_id)
  ON CONFLICT (user_id) DO NOTHING;

  SELECT s.current_streak, s.longest_streak, s.streak_shields, s.total_xp, s.daily_goal, s.last_study_date
    INTO v_cur_streak, v_long_streak, v_shields, v_xp, v_goal, v_last_date
    FROM public.user_vocab_stats s
   WHERE s.user_id = p_user_id
     FOR UPDATE;

  IF v_last_date IS NULL THEN
    v_cur_streak := 1;
    v_shield_used := FALSE;
  ELSIF v_last_date = v_today THEN
    v_shield_used := FALSE;
  ELSIF v_last_date = v_today - 1 THEN
    v_cur_streak := GREATEST(1, v_cur_streak + 1);
    v_shield_used := FALSE;
  ELSIF v_last_date = v_today - 2 AND v_shields > 0 THEN
    v_cur_streak := GREATEST(1, v_cur_streak + 1);
    v_shields := v_shields - 1;
    v_shield_used := TRUE;
  ELSIF v_last_date < v_today THEN
    v_cur_streak := 1;
    v_shield_used := FALSE;
  END IF;

  v_long_streak := GREATEST(v_long_streak, v_cur_streak);
  v_xp := v_xp + v_safe_xp;
  v_last_date := GREATEST(COALESCE(v_last_date, v_today), v_today);

  UPDATE public.user_vocab_stats
     SET current_streak = v_cur_streak,
         longest_streak = v_long_streak,
         streak_shields = v_shields,
         total_xp = v_xp,
         last_study_date = v_last_date,
         updated_at = NOW()
   WHERE user_id = p_user_id;

  UPDATE public.profiles
     SET streak_count = CASE
           WHEN last_active_date = v_today THEN GREATEST(streak_count, v_cur_streak)
           WHEN last_active_date = v_today - 1 THEN GREATEST(streak_count + 1, v_cur_streak)
           ELSE GREATEST(1, v_cur_streak)
         END,
         last_active_date = v_today
   WHERE id = p_user_id
     AND (last_active_date IS NULL OR last_active_date <= v_today);

  RETURN QUERY
  SELECT
    p_card_id,
    v_cur_streak,
    v_long_streak,
    v_shields,
    v_xp,
    v_goal,
    v_last_date,
    v_shield_used;
END;
$$;

REVOKE ALL ON FUNCTION public.submit_vocabloop_review(
  UUID, UUID, SMALLINT, SMALLINT, INT, BOOLEAN,
  SMALLINT, REAL, REAL, INT, INT, INT,
  TIMESTAMPTZ, SMALLINT, INT, NUMERIC
) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.submit_vocabloop_review(
  UUID, UUID, SMALLINT, SMALLINT, INT, BOOLEAN,
  SMALLINT, REAL, REAL, INT, INT, INT,
  TIMESTAMPTZ, SMALLINT, INT, NUMERIC
) TO service_role;

-- 4. Fix MASTER-005: Isolate webhook_event_id by order_code in fulfill_paid_order_atomic
CREATE OR REPLACE FUNCTION public.fulfill_paid_order_atomic(
  p_order_code BIGINT,
  p_amount_vnd INT,
  p_event_id TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_existing_event public.orders%ROWTYPE;
  v_order public.orders%ROWTYPE;
  v_profile public.profiles%ROWTYPE;
  v_referrer public.profiles%ROWTYPE;
  v_referral public.referrals%ROWTYPE;
  v_referral_cfg JSONB;
  v_ref_enabled BOOLEAN := FALSE;
  v_referrer_bonus_days INT := 0;
  v_referred_bonus_days INT := 0;
  v_duration_months INT := 1;
  v_now TIMESTAMPTZ := NOW();
  v_base_time TIMESTAMPTZ;
  v_new_expiry TIMESTAMPTZ;
  v_referrer_base TIMESTAMPTZ;
  v_referrer_new_expiry TIMESTAMPTZ;
BEGIN
  IF p_order_code IS NULL OR p_order_code <= 0 THEN
    RETURN jsonb_build_object(
      'ok', FALSE,
      'status', 400,
      'message', 'Mã đơn hàng không hợp lệ.'
    );
  END IF;

  IF p_event_id IS NULL OR LENGTH(TRIM(p_event_id)) = 0 THEN
    RETURN jsonb_build_object(
      'ok', FALSE,
      'status', 400,
      'message', 'Thiếu mã sự kiện webhook (eventId).'
    );
  END IF;

  -- Idempotency check 1: duplicate webhook_event_id MUST match the exact same order_code
  SELECT *
  INTO v_existing_event
  FROM public.orders
  WHERE webhook_event_id = p_event_id
  LIMIT 1;

  IF FOUND THEN
    IF v_existing_event.order_code IS DISTINCT FROM p_order_code THEN
      RETURN jsonb_build_object(
        'ok', FALSE,
        'status', 409,
        'code', 'WEBHOOK_EVENT_ORDER_MISMATCH',
        'message', 'Mã sự kiện webhook đã gắn cho đơn hàng khác, cần đối soát thủ công.'
      );
    END IF;

    SELECT *
    INTO v_profile
    FROM public.profiles
    WHERE id = v_existing_event.user_id;

    RETURN jsonb_build_object(
      'ok', TRUE,
      'status', 200,
      'idempotent', TRUE,
      'premium_expires_at', v_profile.premium_expires_at,
      'message', 'Webhook đã được xử lý trước đó (idempotent).'
    );
  END IF;

  -- Lock target order row to serialize concurrent webhooks for the same order
  SELECT *
  INTO v_order
  FROM public.orders
  WHERE order_code = p_order_code
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'ok', FALSE,
      'status', 404,
      'message', 'Không tìm thấy đơn hàng.'
    );
  END IF;

  -- Idempotency check 2: order already marked paid
  IF v_order.status = 'paid' THEN
    SELECT *
    INTO v_profile
    FROM public.profiles
    WHERE id = v_order.user_id;

    RETURN jsonb_build_object(
      'ok', TRUE,
      'status', 200,
      'idempotent', TRUE,
      'premium_expires_at', v_profile.premium_expires_at,
      'message', 'Đơn hàng đã thanh toán trước đó (idempotent).'
    );
  END IF;

  -- Reject orders in terminal non-pending states (cancelled / expired / refunded)
  IF v_order.status <> 'pending' THEN
    RETURN jsonb_build_object(
      'ok', FALSE,
      'status', 409,
      'message', format('Đơn hàng đang ở trạng thái %s, không thể tự động kích hoạt.', v_order.status)
    );
  END IF;

  -- Strict payment amount check (reject null / zero / underpayment)
  IF p_amount_vnd IS NULL OR p_amount_vnd <= 0 OR p_amount_vnd < v_order.amount_vnd THEN
    RETURN jsonb_build_object(
      'ok', FALSE,
      'status', 400,
      'message', 'Số tiền thanh toán không khớp đơn hàng.'
    );
  END IF;

  -- Lock buyer profile row before mutating anything; abort tx if user profile is missing
  SELECT *
  INTO v_profile
  FROM public.profiles
  WHERE id = v_order.user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Target buyer profile % not found for order %', v_order.user_id, v_order.order_code;
  END IF;

  SELECT COALESCE(
    NULLIF(v_order.duration_months, 0),
    (SELECT pp.duration_months FROM public.pricing_plans pp WHERE pp.id = v_order.plan_id),
    1
  )
  INTO v_duration_months;

  UPDATE public.orders
  SET
    status = 'paid',
    webhook_event_id = p_event_id,
    paid_at = v_now
  WHERE id = v_order.id;

  IF v_order.promo_code IS NOT NULL AND LENGTH(TRIM(v_order.promo_code)) > 0 THEN
    UPDATE public.promo_codes
    SET current_uses = COALESCE(current_uses, 0) + 1
    WHERE UPPER(code) = UPPER(TRIM(v_order.promo_code));
  END IF;

  v_base_time := CASE
    WHEN v_profile.premium_expires_at IS NOT NULL AND v_profile.premium_expires_at > v_now
      THEN v_profile.premium_expires_at
    ELSE v_now
  END;
  v_new_expiry := v_base_time + make_interval(months => GREATEST(1, v_duration_months));

  SELECT *
  INTO v_referral
  FROM public.referrals
  WHERE referred_user_id = v_order.user_id
    AND status = 'signed_up'
  FOR UPDATE;

  IF FOUND THEN
    UPDATE public.referrals
    SET
      status = 'converted_premium',
      converted_at = v_now
    WHERE id = v_referral.id;

    SELECT value
    INTO v_referral_cfg
    FROM public.site_settings
    WHERE key = 'referral';

    v_ref_enabled := COALESCE((v_referral_cfg->>'isEnabled')::BOOLEAN, TRUE);
    v_referrer_bonus_days := GREATEST(0, LEAST(90, COALESCE((v_referral_cfg->>'referrerBonusDays')::INT, 14)));
    v_referred_bonus_days := GREATEST(0, LEAST(90, COALESCE((v_referral_cfg->>'referredBonusDays')::INT, 7)));

    IF v_ref_enabled THEN
      IF v_referred_bonus_days > 0 THEN
        v_new_expiry := v_new_expiry + make_interval(days => v_referred_bonus_days);
      END IF;

      IF v_referrer_bonus_days > 0 AND v_referral.referrer_id IS DISTINCT FROM v_order.user_id THEN
        SELECT *
        INTO v_referrer
        FROM public.profiles
        WHERE id = v_referral.referrer_id
        FOR UPDATE;

        IF FOUND THEN
          v_referrer_base := CASE
            WHEN v_referrer.premium_expires_at IS NOT NULL AND v_referrer.premium_expires_at > v_now
              THEN v_referrer.premium_expires_at
            ELSE v_now
          END;
          v_referrer_new_expiry := v_referrer_base + make_interval(days => v_referrer_bonus_days);

          UPDATE public.profiles
          SET premium_expires_at = v_referrer_new_expiry
          WHERE id = v_referrer.id;
        END IF;
      END IF;
    END IF;
  END IF;

  UPDATE public.profiles
  SET premium_expires_at = v_new_expiry
  WHERE id = v_order.user_id;

  RETURN jsonb_build_object(
    'ok', TRUE,
    'status', 200,
    'idempotent', FALSE,
    'premium_expires_at', v_new_expiry,
    'message', 'Đã xác nhận thanh toán và kích hoạt Premium thành công.'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.fulfill_paid_order_atomic(BIGINT, INT, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fulfill_paid_order_atomic(BIGINT, INT, TEXT)
  TO service_role;

-- 5. Fix MASTER-131(a): Filter cached=FALSE and status='completed' in get_daily_ai_spend_usd
CREATE OR REPLACE FUNCTION public.get_daily_ai_spend_usd(p_since TIMESTAMPTZ)
RETURNS NUMERIC
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(SUM(estimated_cost_usd), 0)::NUMERIC(12, 6)
  FROM public.ai_usage_logs
  WHERE created_at >= p_since
    AND COALESCE(cached, FALSE) = FALSE
    AND COALESCE(status, 'completed') = 'completed';
$$;

REVOKE ALL ON FUNCTION public.get_daily_ai_spend_usd(TIMESTAMPTZ)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_daily_ai_spend_usd(TIMESTAMPTZ)
  TO service_role;

-- 6. Fix MASTER-131(b): Case-insensitive promo_code comparison in create_or_reuse_checkout_order
CREATE OR REPLACE FUNCTION public.create_or_reuse_checkout_order(
  p_user_id uuid, p_plan_slug text, p_provider text,
  p_promo_code text, p_reservation_ttl_minutes integer, p_intent_id uuid
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
  v_plan_id uuid;
  v_promo text := nullif(upper(btrim(p_promo_code)), '');
  v_result jsonb;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_user_id AND NOT COALESCE(is_locked, FALSE)) THEN
    RETURN jsonb_build_object('ok', false, 'status', 403, 'error', 'Tài khoản không thể tạo đơn hàng.');
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('checkout:' || p_user_id::text, 0));
  SELECT id INTO v_plan_id FROM public.pricing_plans WHERE slug = p_plan_slug;

  IF p_intent_id IS NOT NULL THEN
    SELECT * INTO v_order FROM public.orders
      WHERE user_id = p_user_id AND checkout_intent_id = p_intent_id;
    IF FOUND THEN
      IF v_order.plan_id IS DISTINCT FROM v_plan_id OR v_order.provider <> p_provider
         OR nullif(upper(btrim(coalesce(v_order.promo_code, ''))), '') IS DISTINCT FROM v_promo THEN
        RETURN jsonb_build_object('ok', false, 'status', 409, 'error', 'Yêu cầu thanh toán đã được dùng cho giao dịch khác.');
      END IF;
      RETURN jsonb_build_object('ok', true, 'status', 200, 'order', to_jsonb(v_order));
    END IF;
  END IF;

  SELECT * INTO v_order FROM public.orders
    WHERE user_id = p_user_id AND plan_id = v_plan_id AND provider = p_provider
      AND nullif(upper(btrim(coalesce(promo_code, ''))), '') IS NOT DISTINCT FROM v_promo
      AND status = 'pending'
      AND created_at > now() - interval '30 minutes'
    ORDER BY created_at DESC, id LIMIT 1;
  IF FOUND THEN
    RETURN jsonb_build_object('ok', true, 'status', 200, 'order', to_jsonb(v_order));
  END IF;

  v_result := public.create_checkout_order_atomic(
    p_user_id, p_plan_slug, p_provider, p_promo_code, p_reservation_ttl_minutes
  );
  IF (v_result->>'ok')::boolean AND p_intent_id IS NOT NULL THEN
    UPDATE public.orders SET checkout_intent_id = p_intent_id
      WHERE id = (v_result->'order'->>'id')::uuid
      RETURNING * INTO STRICT v_order;
    RETURN jsonb_set(v_result, '{order}', to_jsonb(v_order));
  END IF;
  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.create_or_reuse_checkout_order(uuid,text,text,text,integer,uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_or_reuse_checkout_order(uuid,text,text,text,integer,uuid)
  TO service_role;
