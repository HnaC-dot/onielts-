-- =============================================================================
-- Migration 0036: Wave 3 Storage Active-Account Guard, Leaderboard Privacy & Inbox RBAC
-- =============================================================================
-- Addresses:
--   MASTER-061: Locked accounts (`is_locked = TRUE`) must not read/upload/delete on
--               Supabase Storage (`speaking-audio`, `writing-charts`).
--   MASTER-101: Add `profiles.hide_from_leaderboard` boolean opt-out column.
--   MASTER-105: Align `contact_messages` and `feature_requests` RLS SELECT/UPDATE with
--               CSKH editor permissions while keeping DELETE strictly admin-only.
-- Backward-compatible, idempotent migration.
-- =============================================================================

-- 1. MASTER-101: Opt-out flag on public.profiles (allowed in profiles_update_own_safe)
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS hide_from_leaderboard BOOLEAN NOT NULL DEFAULT FALSE;

-- 2. MASTER-061: Require active (non-locked) account on private user Storage buckets
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'storage' AND c.relname = 'objects'
  ) THEN
    DROP POLICY IF EXISTS "storage_speaking_audio_own" ON storage.objects;
    CREATE POLICY "storage_speaking_audio_own" ON storage.objects
      FOR ALL
      USING (
        bucket_id = 'speaking-audio'
        AND (
          (auth.uid()::text = (storage.foldername(name))[1] AND public.current_account_is_active())
          OR public.is_admin()
        )
      )
      WITH CHECK (
        bucket_id = 'speaking-audio'
        AND (
          (auth.uid()::text = (storage.foldername(name))[1] AND public.current_account_is_active())
          OR public.is_admin()
        )
      );

    DROP POLICY IF EXISTS "storage_writing_charts_own" ON storage.objects;
    CREATE POLICY "storage_writing_charts_own" ON storage.objects
      FOR ALL
      USING (
        bucket_id = 'writing-charts'
        AND (
          (auth.uid()::text = (storage.foldername(name))[1] AND public.current_account_is_active())
          OR public.is_admin()
        )
      )
      WITH CHECK (
        bucket_id = 'writing-charts'
        AND (
          (auth.uid()::text = (storage.foldername(name))[1] AND public.current_account_is_active())
          OR public.is_admin()
        )
      );
  END IF;
END $$;

-- 3. MASTER-105: Align CSKH inbox RLS (editor+ SELECT/UPDATE, admin-only DELETE)
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'contact_messages'
  ) THEN
    DROP POLICY IF EXISTS "contact_messages_editor_cskh_select" ON public.contact_messages;
    CREATE POLICY "contact_messages_editor_cskh_select" ON public.contact_messages
      FOR SELECT TO authenticated
      USING (
        EXISTS (
          SELECT 1 FROM public.profiles p
          WHERE p.id = auth.uid()
            AND p.role IN ('admin', 'editor')
            AND COALESCE(p.is_locked, FALSE) = FALSE
        )
      );

    DROP POLICY IF EXISTS "contact_messages_editor_cskh_update" ON public.contact_messages;
    CREATE POLICY "contact_messages_editor_cskh_update" ON public.contact_messages
      FOR UPDATE TO authenticated
      USING (
        EXISTS (
          SELECT 1 FROM public.profiles p
          WHERE p.id = auth.uid()
            AND p.role IN ('admin', 'editor')
            AND COALESCE(p.is_locked, FALSE) = FALSE
        )
      )
      WITH CHECK (
        EXISTS (
          SELECT 1 FROM public.profiles p
          WHERE p.id = auth.uid()
            AND p.role IN ('admin', 'editor')
            AND COALESCE(p.is_locked, FALSE) = FALSE
        )
      );
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'feature_requests'
  ) THEN
    DROP POLICY IF EXISTS "feature_requests_editor_cskh_update" ON public.feature_requests;
    CREATE POLICY "feature_requests_editor_cskh_update" ON public.feature_requests
      FOR UPDATE TO authenticated
      USING (
        EXISTS (
          SELECT 1 FROM public.profiles p
          WHERE p.id = auth.uid()
            AND p.role IN ('admin', 'editor')
            AND COALESCE(p.is_locked, FALSE) = FALSE
        )
      )
      WITH CHECK (
        EXISTS (
          SELECT 1 FROM public.profiles p
          WHERE p.id = auth.uid()
            AND p.role IN ('admin', 'editor')
            AND COALESCE(p.is_locked, FALSE) = FALSE
        )
      );
  END IF;
END $$;
