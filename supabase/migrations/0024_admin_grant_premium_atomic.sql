CREATE OR REPLACE FUNCTION public.admin_grant_premium_atomic(
  p_user_id uuid, p_months integer,
  p_role text DEFAULT NULL, p_locked boolean DEFAULT NULL
) RETURNS uuid
LANGUAGE plpgsql SECURITY INVOKER
SET search_path = pg_catalog
AS $$
DECLARE
  v_expiry timestamptz;
  v_id uuid;
BEGIN
  IF current_user <> 'service_role' THEN
    RAISE EXCEPTION 'Service role required' USING ERRCODE = '42501';
  END IF;
  IF p_months IS NULL OR p_months NOT BETWEEN 1 AND 36 THEN
    RAISE EXCEPTION 'Invalid month count' USING ERRCODE = '22023';
  END IF;

  SELECT premium_expires_at INTO STRICT v_expiry
  FROM public.profiles WHERE id = p_user_id FOR UPDATE;

  UPDATE public.profiles
  SET premium_expires_at = greatest(coalesce(v_expiry, now()), now())
                          + make_interval(months => p_months),
      role = coalesce(p_role, role),
      is_locked = coalesce(p_locked, is_locked)
  WHERE id = p_user_id
  RETURNING id INTO STRICT v_id;
  RETURN v_id;
END;
$$;
