-- Synthetic Reading exercise for the isolated Preview smoke test.
INSERT INTO public.ielts_tests (
  slug, skill, title_vi, title_en, duration_minutes, is_published, test_data
) VALUES (
  'preview-reading-draft-fixture', 'reading', 'Đề Reading mẫu trên Preview', 'Preview Reading exercise', 10, TRUE,
  '{
    "questionCount": 1,
    "sections": [
      {
        "id": "preview-passage",
        "title": "The reading room",
        "instruction": "Choose the correct answer.",
        "passage": "The new reading room opens at nine every morning.",
        "questions": [
          {
            "id": "preview-q1",
            "number": 1,
            "type": "mcq",
            "prompt": "When does the room open?",
            "options": ["A. At nine", "B. At ten"],
            "correctAnswers": ["A"],
            "explanation_vi": "Phòng đọc mở lúc chín giờ.",
            "explanation_en": "The room opens at nine."
          }
        ]
      }
    ]
  }'::jsonb
) ON CONFLICT (slug) DO NOTHING;
