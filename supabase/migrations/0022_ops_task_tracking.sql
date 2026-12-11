CREATE TABLE public.ops_task_success (
  task text PRIMARY KEY,
  last_success_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.ops_task_success ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ops_task_success FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.ops_task_success TO service_role;
