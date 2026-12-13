-- Keep feedback and its optional screenshot together under the existing inbox RLS.
-- The inbox only selects has_image. Staff request the image separately.
ALTER TABLE public.contact_messages
  ADD COLUMN IF NOT EXISTS onie_category TEXT
    CHECK (onie_category IN ('bug', 'idea', 'test', 'experience', 'praise')),
  ADD COLUMN IF NOT EXISTS onie_image TEXT
    CHECK (onie_image IS NULL OR (onie_category IS NOT NULL AND octet_length(onie_image) <= 1400000)),
  ADD COLUMN IF NOT EXISTS has_image BOOLEAN GENERATED ALWAYS AS (onie_image IS NOT NULL) STORED;

ALTER TABLE public.contact_messages
  DROP CONSTRAINT IF EXISTS contact_messages_status_check,
  ADD CONSTRAINT contact_messages_status_check CHECK (status IN ('new', 'processing', 'replied'));
