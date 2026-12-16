-- =============================================================================
-- Ôn IELTS — Migration 0027: YouTube Dictation Grants & IELTS Band 0.0 Alignment
-- Strictly additive & idempotent. Never modifies migrations 0001–0026.
--
-- 1. Grants base SQL privileges on public.youtube_dictation_progress to
--    `authenticated` and `service_role` (revoking `PUBLIC, anon`), matching
--    migration 0010 (`test_session_drafts`) so RLS policies govern access
--    instead of failing with PostgreSQL 42501 (`permission denied for table`).
-- 2. Aligns untouched default band_conversion_tables rows so 0/40 maps to
--    Band 0.0 (and 1/40 -> 1.0, 2-3 -> 2.0 for Listening / Academic Reading;
--    0 -> 0.0, 1-2 -> 1.0, 3-5 -> 2.0 for General Reading).
-- =============================================================================

-- 1. Explicit table grants for public.youtube_dictation_progress
REVOKE ALL ON public.youtube_dictation_progress FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.youtube_dictation_progress TO authenticated;
GRANT ALL ON public.youtube_dictation_progress TO service_role;

-- 2. Align default 0-raw band conversion rows so blank 0/40 yields Band 0.0
DO $$
DECLARE
  v_skill text;
BEGIN
  FOREACH v_skill IN ARRAY ARRAY['listening', 'reading_academic'] LOOP
    UPDATE public.band_conversion_tables
       SET min_raw = 2, updated_at = NOW()
     WHERE skill = v_skill
       AND min_raw = 0
       AND max_raw = 3
       AND band_score = 2.0;

    IF NOT EXISTS (
      SELECT 1 FROM public.band_conversion_tables
       WHERE skill = v_skill AND min_raw <= 1 AND max_raw >= 1
    ) THEN
      INSERT INTO public.band_conversion_tables (skill, min_raw, max_raw, band_score)
      VALUES (v_skill, 1, 1, 1.0);
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM public.band_conversion_tables
       WHERE skill = v_skill AND min_raw = 0
    ) THEN
      INSERT INTO public.band_conversion_tables (skill, min_raw, max_raw, band_score)
      VALUES (v_skill, 0, 0, 0.0);
    END IF;
  END LOOP;

  UPDATE public.band_conversion_tables
     SET min_raw = 3, updated_at = NOW()
   WHERE skill = 'reading_general'
     AND min_raw = 0
     AND max_raw = 5
     AND band_score = 2.0;

  IF NOT EXISTS (
    SELECT 1 FROM public.band_conversion_tables
     WHERE skill = 'reading_general' AND min_raw <= 1 AND max_raw >= 1
  ) THEN
    INSERT INTO public.band_conversion_tables (skill, min_raw, max_raw, band_score)
    VALUES ('reading_general', 1, 2, 1.0);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.band_conversion_tables
     WHERE skill = 'reading_general' AND min_raw = 0
  ) THEN
    INSERT INTO public.band_conversion_tables (skill, min_raw, max_raw, band_score)
    VALUES ('reading_general', 0, 0, 0.0);
  END IF;
END;
$$;
