-- 0039_supabase_pg_cron_ops.sql
-- Reliable primary 30-minute ops cron scheduler using Supabase pg_cron + pg_net + Vault.
-- Replaces unreliable GitHub Actions schedule-only triggers (which experienced 3.4h-9.7h gaps
-- against /api/health's 2h staleness threshold) while keeping .github/workflows/ops-crons.yml
-- as a redundant fallback.
--
-- One-time Vault setup in Supabase SQL Editor (never commit secret values):
--   SELECT vault.create_secret('<CRON_SECRET>', 'ops_cron_secret', 'Bearer secret for /api/cron/*');
--   -- Optional override (defaults to https://onielts.vn):
--   -- SELECT vault.create_secret('https://onielts.vn', 'ops_site_url', 'Production base URL');
--
-- Security:
--   - Function lives in non-exposed `private` schema (never exposed via PostgREST Data API).
--   - Uses SECURITY INVOKER (pg_cron executes as postgres) and pinned empty search_path.
--   - Revokes all privileges from PUBLIC, anon, authenticated.
--   - Enforces a strict allowlist of ops cron paths.
--   - Reads bearer token from Supabase Vault (`ops_cron_secret`); skips safely if unset.
--   - Gracefully no-ops on plain Postgres instances (e.g. Docker RLS test harness) where
--     pg_cron / pg_net / supabase_vault are unavailable.

CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon, authenticated;

DO $$
DECLARE
  has_pg_cron boolean;
  has_pg_net boolean;
  has_vault boolean;
BEGIN
  SELECT EXISTS (SELECT 1 FROM pg_available_extensions WHERE name = 'pg_cron') INTO has_pg_cron;
  SELECT EXISTS (SELECT 1 FROM pg_available_extensions WHERE name = 'pg_net') INTO has_pg_net;
  SELECT EXISTS (SELECT 1 FROM pg_available_extensions WHERE name = 'supabase_vault') INTO has_vault;

  IF NOT (has_pg_cron AND has_pg_net AND has_vault) THEN
    RAISE NOTICE 'Skipping pg_cron/pg_net ops scheduler setup (extensions unavailable in this Postgres instance).';
    RETURN;
  END IF;

  CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA pg_catalog;
  CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;

  CREATE OR REPLACE FUNCTION private.invoke_ops_cron(p_path text)
  RETURNS bigint
  LANGUAGE plpgsql
  SECURITY INVOKER
  SET search_path = ''
  AS $fn$
  DECLARE
    v_secret text;
    v_site_url text;
    v_request_id bigint;
  BEGIN
    IF p_path NOT IN ('/api/cron/publish-scheduled', '/api/cron/expire-pending-orders') THEN
      RAISE EXCEPTION 'Disallowed ops cron path: %', p_path;
    END IF;

    SELECT decrypted_secret
      INTO v_secret
      FROM vault.decrypted_secrets
     WHERE name = 'ops_cron_secret'
     LIMIT 1;

    IF v_secret IS NULL OR btrim(v_secret) = '' THEN
      RAISE NOTICE 'ops_cron_secret is not configured in vault.secrets; skipping %', p_path;
      RETURN NULL;
    END IF;

    SELECT decrypted_secret
      INTO v_site_url
      FROM vault.decrypted_secrets
     WHERE name = 'ops_site_url'
     LIMIT 1;

    v_site_url := COALESCE(NULLIF(btrim(v_site_url), ''), 'https://onielts.vn');

    SELECT net.http_post(
      url := rtrim(v_site_url, '/') || p_path,
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer ' || btrim(v_secret)
      ),
      body := '{}'::jsonb,
      timeout_milliseconds := 55000
    )
    INTO v_request_id;

    RETURN v_request_id;
  END;
  $fn$;

  REVOKE ALL ON FUNCTION private.invoke_ops_cron(text) FROM PUBLIC, anon, authenticated;

  -- Idempotent upsert by job name: stagger the two jobs by 5 minutes to avoid cold-start contention.
  PERFORM cron.schedule(
    'onielts-publish-scheduled',
    '*/30 * * * *',
    $cmd$SELECT private.invoke_ops_cron('/api/cron/publish-scheduled');$cmd$
  );

  PERFORM cron.schedule(
    'onielts-expire-pending-orders',
    '5,35 * * * *',
    $cmd$SELECT private.invoke_ops_cron('/api/cron/expire-pending-orders');$cmd$
  );
END
$$;
