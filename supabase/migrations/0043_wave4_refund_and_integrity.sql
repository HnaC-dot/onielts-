-- =============================================================================
-- Migration 0043: Wave 4 — Payment Lifecycle (Deleted Buyer + Atomic Refund)
--                 & Atomic Streak Concurrency Protection
-- Covers: POST-039 (delayed webhook for deleted user + refund_order_atomic),
--         POST-042 (bump_user_streak_atomic FOR UPDATE lock)
-- =============================================================================

-- 1. POST-039: Update fulfill_paid_order_atomic so delayed PayOS webhooks for
--    deleted learner accounts (user_id IS NULL or profile missing) settle the
--    order cleanly for manual reconciliation instead of raising HTTP 500 loops.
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

  -- POST-039: Handle delayed payment arriving after learner deleted their account
  IF v_order.user_id IS NULL THEN
    UPDATE public.orders
    SET
      status = 'paid',
      webhook_event_id = p_event_id,
      paid_at = v_now
    WHERE id = v_order.id;

    RETURN jsonb_build_object(
      'ok', TRUE,
      'status', 200,
      'idempotent', FALSE,
      'code', 'BUYER_ACCOUNT_DELETED',
      'premium_expires_at', NULL,
      'message', 'Đã ghi nhận thanh toán cho tài khoản đã xóa; cần đối soát hoàn tiền thủ công.'
    );
  END IF;

  SELECT *
  INTO v_profile
  FROM public.profiles
  WHERE id = v_order.user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    UPDATE public.orders
    SET
      status = 'paid',
      webhook_event_id = p_event_id,
      paid_at = v_now
    WHERE id = v_order.id;

    RETURN jsonb_build_object(
      'ok', TRUE,
      'status', 200,
      'idempotent', FALSE,
      'code', 'BUYER_ACCOUNT_DELETED',
      'premium_expires_at', NULL,
      'message', 'Đã ghi nhận thanh toán nhưng hồ sơ người mua không còn tồn tại; cần đối soát hoàn tiền thủ công.'
    );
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

-- 2. POST-039: Atomic admin refund primitive (marks paid order refunded & rolls
--    back granted duration_months without wiping earlier active subscriptions).
CREATE OR REPLACE FUNCTION public.refund_order_atomic(
  p_order_id UUID,
  p_actor_id UUID DEFAULT NULL,
  p_reason TEXT DEFAULT ''
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
  v_profile public.profiles%ROWTYPE;
  v_duration_months INT := 1;
  v_now TIMESTAMPTZ := NOW();
  v_next_expiry TIMESTAMPTZ := NULL;
BEGIN
  IF p_order_id IS NULL THEN
    RETURN jsonb_build_object('ok', FALSE, 'status', 400, 'message', 'Thiếu order_id.');
  END IF;

  SELECT * INTO v_order
  FROM public.orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', FALSE, 'status', 404, 'message', 'Không tìm thấy đơn hàng.');
  END IF;

  IF v_order.status = 'refunded' THEN
    RETURN jsonb_build_object(
      'ok', TRUE,
      'status', 200,
      'idempotent', TRUE,
      'message', 'Đơn hàng đã được hoàn tiền trước đó.'
    );
  END IF;

  IF v_order.status <> 'paid' THEN
    RETURN jsonb_build_object(
      'ok', FALSE,
      'status', 409,
      'message', format('Chỉ có thể hoàn tiền đơn ở trạng thái paid (hiện tại: %s).', v_order.status)
    );
  END IF;

  SELECT COALESCE(
    NULLIF(v_order.duration_months, 0),
    (SELECT pp.duration_months FROM public.pricing_plans pp WHERE pp.id = v_order.plan_id),
    1
  )
  INTO v_duration_months;

  UPDATE public.orders
  SET status = 'refunded'
  WHERE id = v_order.id;

  IF v_order.user_id IS NOT NULL THEN
    SELECT * INTO v_profile
    FROM public.profiles
    WHERE id = v_order.user_id
    FOR UPDATE;

    IF FOUND AND v_profile.premium_expires_at IS NOT NULL THEN
      v_next_expiry := v_profile.premium_expires_at - make_interval(months => GREATEST(1, v_duration_months));
      IF v_next_expiry <= v_now THEN
        v_next_expiry := NULL;
      END IF;
      UPDATE public.profiles
      SET premium_expires_at = v_next_expiry
      WHERE id = v_order.user_id;
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'ok', TRUE,
    'status', 200,
    'idempotent', FALSE,
    'order_id', v_order.id,
    'order_code', v_order.order_code,
    'premium_expires_at', v_next_expiry,
    'actor_id', p_actor_id,
    'reason', COALESCE(LEFT(TRIM(p_reason), 500), ''),
    'message', 'Đã chuyển trạng thái đơn sang refunded và điều chỉnh hạn Premium.'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.refund_order_atomic(UUID, UUID, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.refund_order_atomic(UUID, UUID, TEXT)
  TO service_role;

-- 3. POST-042: Atomic global streak bump with FOR UPDATE lock (no read-modify-write race)
CREATE OR REPLACE FUNCTION public.bump_user_streak_atomic(
  p_user_id UUID,
  p_vn_today DATE
)
RETURNS TABLE (
  streak_count INT,
  last_active_date DATE,
  changed BOOLEAN
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_profile public.profiles%ROWTYPE;
  v_next_streak INT;
BEGIN
  SELECT * INTO v_profile
  FROM public.profiles
  WHERE id = p_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT 0, NULL::DATE, FALSE;
    RETURN;
  END IF;

  IF v_profile.last_active_date IS NOT NULL AND v_profile.last_active_date >= p_vn_today THEN
    RETURN QUERY SELECT v_profile.streak_count, v_profile.last_active_date, FALSE;
    RETURN;
  END IF;

  IF v_profile.last_active_date = p_vn_today - 1 THEN
    v_next_streak := GREATEST(1, COALESCE(v_profile.streak_count, 0) + 1);
  ELSE
    v_next_streak := 1;
  END IF;

  UPDATE public.profiles
  SET
    streak_count = v_next_streak,
    last_active_date = p_vn_today
  WHERE id = p_user_id;

  RETURN QUERY SELECT v_next_streak, p_vn_today, TRUE;
END;
$$;

REVOKE ALL ON FUNCTION public.bump_user_streak_atomic(UUID, DATE)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.bump_user_streak_atomic(UUID, DATE)
  TO service_role;

-- 4. POST-052: Refund reserved Azure TTS characters if synthesis fails (HTTP 502)
CREATE OR REPLACE FUNCTION public.refund_speaking_tts_characters(
  p_user_id UUID,
  p_characters INTEGER
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_day DATE := (NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh')::DATE;
  v_user TEXT := p_user_id::TEXT;
BEGIN
  IF p_user_id IS NULL OR p_characters IS NULL OR p_characters < 1 OR p_characters > 5000 THEN
    RETURN;
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('speaking-tts:' || v_day::TEXT, 0));
  UPDATE public.speaking_tts_usage
  SET characters = GREATEST(0, characters - p_characters)
  WHERE usage_day = v_day AND subject IN ('site', v_user);
END;
$$;

REVOKE ALL ON FUNCTION public.refund_speaking_tts_characters(UUID, INTEGER)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.refund_speaking_tts_characters(UUID, INTEGER)
  TO service_role;
