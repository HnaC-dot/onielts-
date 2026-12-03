-- Versioned listening tests reuse the private test_data JSONB and existing attempt FK.
CREATE UNIQUE INDEX IF NOT EXISTS ielts_listening_source_id_idx
  ON public.ielts_tests ((test_data->'listening'->>'sourceId'))
  WHERE skill = 'listening' AND test_data ? 'listening';

CREATE INDEX IF NOT EXISTS ielts_listening_catalog_idx
  ON public.ielts_tests ((test_data->'listening'->>'source'), (test_data->'listening'->>'bookNumber'), (test_data->'listening'->>'testNumber'))
  WHERE skill = 'listening';

CREATE OR REPLACE FUNCTION public.import_listening_test(payload jsonb, update_existing boolean, actor uuid)
RETURNS text LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  saved uuid;
BEGIN
  IF NOT update_existing THEN
    INSERT INTO public.ielts_tests(slug, skill, module, title_vi, title_en, duration_minutes, difficulty, test_data, is_published, created_by)
    VALUES (payload->>'slug', 'listening', payload->>'module', payload->>'title_vi', payload->>'title_en',
      (payload->>'duration_minutes')::integer, payload->>'difficulty', payload->'test_data', false, actor)
    ON CONFLICT (slug) DO NOTHING RETURNING id INTO saved;
  ELSE
    INSERT INTO public.ielts_tests(slug, skill, module, title_vi, title_en, duration_minutes, difficulty, test_data, is_published, created_by)
    VALUES (payload->>'slug', 'listening', payload->>'module', payload->>'title_vi', payload->>'title_en',
      (payload->>'duration_minutes')::integer, payload->>'difficulty', payload->'test_data', false, actor)
    ON CONFLICT (slug) DO UPDATE SET
      module = EXCLUDED.module, title_vi = EXCLUDED.title_vi, title_en = EXCLUDED.title_en,
      duration_minutes = EXCLUDED.duration_minutes, difficulty = EXCLUDED.difficulty,
      test_data = EXCLUDED.test_data,
      is_published = CASE WHEN ielts_tests.test_data = EXCLUDED.test_data THEN ielts_tests.is_published ELSE false END
      WHERE ielts_tests.skill = 'listening'
        AND COALESCE(ielts_tests.test_data->'listening'->>'sourceId', EXCLUDED.test_data->'listening'->>'sourceId')
          = EXCLUDED.test_data->'listening'->>'sourceId'
    RETURNING id INTO saved;
  END IF;
  IF saved IS NOT NULL THEN RETURN saved::text; END IF;
  IF update_existing THEN RAISE EXCEPTION 'Conflicting slug or source ID'; END IF;
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.import_listening_test(jsonb, boolean, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.import_listening_test(jsonb, boolean, uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.publish_listening_test(test_id uuid, published boolean, expected_source jsonb)
RETURNS boolean LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  UPDATE public.ielts_tests SET is_published = published
  WHERE id = test_id AND skill = 'listening' AND test_data->'listeningImport' = expected_source;
  RETURN FOUND;
END;
$$;

REVOKE ALL ON FUNCTION public.publish_listening_test(uuid, boolean, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.publish_listening_test(uuid, boolean, jsonb) TO service_role;
