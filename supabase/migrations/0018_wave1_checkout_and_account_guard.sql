-- Introduce a retry-safe checkout entry point while retaining the old RPC for rollback.
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS checkout_intent_id uuid;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS checkout_checked_at timestamptz;
CREATE UNIQUE INDEX IF NOT EXISTS orders_owner_checkout_intent_key
  ON public.orders (user_id, checkout_intent_id) WHERE checkout_intent_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS orders_pending_checkout_check_idx
  ON public.orders (checkout_checked_at ASC NULLS FIRST, created_at)
  WHERE status = 'pending' AND provider = 'payos';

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
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_user_id AND NOT is_locked) THEN
    RETURN jsonb_build_object('ok', false, 'status', 403, 'error', 'Tài khoản không thể tạo đơn hàng.');
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('checkout:' || p_user_id::text, 0));
  SELECT id INTO v_plan_id FROM public.pricing_plans WHERE slug = p_plan_slug;

  IF p_intent_id IS NOT NULL THEN
    SELECT * INTO v_order FROM public.orders
      WHERE user_id = p_user_id AND checkout_intent_id = p_intent_id;
    IF FOUND THEN
      IF v_order.plan_id IS DISTINCT FROM v_plan_id OR v_order.provider <> p_provider
         OR v_order.promo_code IS DISTINCT FROM v_promo THEN
        RETURN jsonb_build_object('ok', false, 'status', 409, 'error', 'Yêu cầu thanh toán đã được dùng cho giao dịch khác.');
      END IF;
      RETURN jsonb_build_object('ok', true, 'status', 200, 'order', to_jsonb(v_order));
    END IF;
  END IF;

  SELECT * INTO v_order FROM public.orders
    WHERE user_id = p_user_id AND plan_id = v_plan_id AND provider = p_provider
      AND promo_code IS NOT DISTINCT FROM v_promo AND status = 'pending'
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

REVOKE ALL ON FUNCTION public.create_or_reuse_checkout_order(uuid,text,text,text,integer,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_or_reuse_checkout_order(uuid,text,text,text,integer,uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.current_account_is_active()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND NOT is_locked);
$$;
REVOKE ALL ON FUNCTION public.current_account_is_active() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.current_account_is_active() TO authenticated;

-- Keep own-profile reads available so the application can display the lock reason.
DO $$
DECLARE name text;
BEGIN
  FOREACH name IN ARRAY ARRAY[
    'test_session_drafts', 'test_attempts', 'test_attempt_answers', 'daily_exam_attempts',
    'writing_submissions', 'speaking_submissions', 'orders', 'ai_usage_logs',
    'ai_conversations', 'course_progress', 'flashcard_sets', 'flashcards', 'youtube_dictation_progress'
  ] LOOP
    EXECUTE format('DROP POLICY IF EXISTS active_account_required ON public.%I', name);
    EXECUTE format(
      'CREATE POLICY active_account_required ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING ((SELECT public.current_account_is_active())) WITH CHECK ((SELECT public.current_account_is_active()))',
      name
    );
  END LOOP;
END;
$$;

-- Reopen a closed order only after an authenticated merchant lookup confirmed full payment.
CREATE OR REPLACE FUNCTION public.fulfill_reconciled_payos_order(
  p_order_code bigint, p_amount_vnd integer, p_event_id text, p_expected_amount integer
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
  v_result jsonb;
BEGIN
  SELECT * INTO v_order FROM public.orders WHERE order_code = p_order_code FOR UPDATE;
  IF NOT FOUND OR v_order.provider <> 'payos' OR v_order.status = 'refunded'
     OR p_expected_amount IS DISTINCT FROM v_order.amount_vnd
     OR p_amount_vnd IS NULL OR p_amount_vnd < v_order.amount_vnd THEN
    RETURN jsonb_build_object('ok', false, 'status', 409, 'message', 'Không thể đối soát đơn PayOS.');
  END IF;
  IF v_order.status IN ('cancelled', 'expired') THEN
    UPDATE public.orders SET status = 'pending' WHERE id = v_order.id;
  END IF;
  v_result := public.fulfill_paid_order_atomic(p_order_code, p_amount_vnd, p_event_id);
  IF NOT EXISTS (SELECT 1 FROM public.orders WHERE id = v_order.id AND status = 'paid') THEN
    IF v_order.status IN ('cancelled', 'expired') THEN
      UPDATE public.orders SET status = v_order.status WHERE id = v_order.id;
    END IF;
    IF coalesce((v_result->>'ok')::boolean, false) THEN
      RETURN jsonb_build_object('ok', false, 'status', 409, 'message', 'Sự kiện đối soát đã gắn với đơn khác.');
    END IF;
  END IF;
  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.fulfill_reconciled_payos_order(bigint,integer,text,integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fulfill_reconciled_payos_order(bigint,integer,text,integer) TO service_role;

CREATE TABLE IF NOT EXISTS public.speaking_tts_usage (
  usage_day date NOT NULL,
  subject text NOT NULL,
  characters integer NOT NULL CHECK (characters >= 0),
  PRIMARY KEY (usage_day, subject)
);
ALTER TABLE public.speaking_tts_usage ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.speaking_tts_usage FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.reserve_speaking_tts_characters(
  p_user_id uuid, p_characters integer, p_user_limit integer, p_site_limit integer
) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_day date := (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date;
  v_user text := p_user_id::text;
  v_site_used integer;
  v_user_used integer;
BEGIN
  IF p_characters IS NULL OR p_characters < 1 OR p_characters > 5000
     OR p_user_limit IS NULL OR p_user_limit < 1 OR p_site_limit IS NULL OR p_site_limit < 1
     OR NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_user_id AND NOT is_locked) THEN
    RETURN 'denied';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('speaking-tts:' || v_day::text, 0));
  SELECT characters INTO v_site_used FROM public.speaking_tts_usage WHERE usage_day = v_day AND subject = 'site';
  SELECT characters INTO v_user_used FROM public.speaking_tts_usage WHERE usage_day = v_day AND subject = v_user;
  IF coalesce(v_user_used, 0)::bigint + p_characters > p_user_limit THEN RETURN 'user_limit'; END IF;
  IF coalesce(v_site_used, 0)::bigint + p_characters > p_site_limit THEN RETURN 'site_limit'; END IF;
  INSERT INTO public.speaking_tts_usage (usage_day, subject, characters)
    VALUES (v_day, 'site', p_characters), (v_day, v_user, p_characters)
    ON CONFLICT (usage_day, subject) DO UPDATE
    SET characters = speaking_tts_usage.characters + EXCLUDED.characters;
  RETURN 'allowed';
END;
$$;

REVOKE ALL ON FUNCTION public.reserve_speaking_tts_characters(uuid,integer,integer,integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_speaking_tts_characters(uuid,integer,integer,integer) TO service_role;
