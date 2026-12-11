-- Keep per-question analytics readable through the existing owner/admin RLS policies.
GRANT SELECT ON TABLE public.test_attempt_answers TO authenticated, service_role;
