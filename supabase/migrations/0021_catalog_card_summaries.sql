-- Exam JSON is not directly selectable by anonymous clients. This view exposes
-- only card fields for published Writing and Speaking tests.
CREATE VIEW public.ielts_catalog_cards WITH (security_barrier = true) AS
SELECT t.slug, t.skill, t.module, t.title_en, t.title_vi, t.duration_minutes, t.created_at,
  CASE t.skill WHEN 'writing' THEN t.test_data->'writingExam'->>'source'
               ELSE t.test_data->'speakingExam'->>'source' END AS source,
  CASE WHEN jsonb_typeof(t.test_data->'writingExam'->'tasks') = 'array'
    THEN jsonb_array_length(t.test_data->'writingExam'->'tasks') ELSE 0 END AS task_count,
  left(t.test_data->'writingExam'->'tasks'->0->'promptParagraphs'->>0, 500) AS preview_prompt,
  coalesce((
    SELECT jsonb_agg(jsonb_build_object(
      'partNumber', part.value->'partNumber',
      'topic', left(part.value->>'topic', 150),
      'questionCount', CASE WHEN jsonb_typeof(part.value->'questions') = 'array'
        THEN jsonb_array_length(part.value->'questions') ELSE 0 END
    ) ORDER BY part.ordinality)
    FROM jsonb_array_elements(CASE WHEN jsonb_typeof(t.test_data->'speakingExam'->'parts') = 'array'
      THEN t.test_data->'speakingExam'->'parts' ELSE '[]'::jsonb END) WITH ORDINALITY AS part(value, ordinality)
  ), '[]'::jsonb) AS parts
FROM public.ielts_tests t
WHERE t.is_published AND (
  (t.skill = 'writing' AND jsonb_typeof(t.test_data->'writingExam') = 'object') OR
  (t.skill = 'speaking' AND jsonb_typeof(t.test_data->'speakingExam') = 'object')
);

REVOKE ALL ON public.ielts_catalog_cards FROM PUBLIC;
GRANT SELECT ON public.ielts_catalog_cards TO anon, authenticated, service_role;
