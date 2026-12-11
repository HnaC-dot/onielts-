CREATE TABLE public.pending_signup_analytics (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE
);
ALTER TABLE public.pending_signup_analytics ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.pending_signup_analytics FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.register_signup_analytics()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  INSERT INTO public.pending_signup_analytics (user_id) VALUES (NEW.id)
    ON CONFLICT DO NOTHING;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.register_signup_analytics() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER on_auth_user_queue_signup_analytics
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.register_signup_analytics();

CREATE OR REPLACE FUNCTION public.claim_signup_analytics(p_user_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  DELETE FROM public.pending_signup_analytics WHERE user_id = p_user_id;
  RETURN FOUND;
END;
$$;
REVOKE ALL ON FUNCTION public.claim_signup_analytics(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_signup_analytics(uuid) TO service_role;
