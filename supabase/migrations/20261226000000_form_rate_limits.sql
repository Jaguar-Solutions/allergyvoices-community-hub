-- Attempt counters for the public form functions (menu-builder-request,
-- city-request, restaurant-submit, restaurant-interests).
--
-- Additive and safe to run twice. The functions work without it: they log
-- that the limiter is unavailable and let the request through.
--
-- No addresses are stored. `client_hash` is an HMAC made in the edge function
-- with a server-side key, and changes every window. '*' is the per-form total.

CREATE TABLE IF NOT EXISTS public.form_rate_limits (
  form         text        NOT NULL,
  client_hash  text        NOT NULL,
  window_start timestamptz NOT NULL,
  expires_at   timestamptz NOT NULL,
  attempts     integer     NOT NULL DEFAULT 1,
  PRIMARY KEY (form, client_hash, window_start)
);

CREATE INDEX IF NOT EXISTS idx_form_rate_limits_expires
  ON public.form_rate_limits(expires_at);

-- No policies on purpose: only the function below, which runs as the table's
-- owner, reads or writes this table.
ALTER TABLE public.form_rate_limits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.form_rate_limits FROM PUBLIC, anon, authenticated, service_role;

-- Counts one attempt and says whether it may proceed. Windows are fixed and
-- aligned to the epoch. Each upsert is atomic, so concurrent calls cannot
-- both take the last place.
CREATE OR REPLACE FUNCTION public.check_form_rate_limit(
  p_form           text,
  p_client_hash    text,     -- NULL: address unknown, apply the total only
  p_window_seconds integer,
  p_max_per_client integer,
  p_max_total      integer
)
RETURNS TABLE (allowed boolean, retry_after integer, total_reached boolean)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_now    timestamptz := pg_catalog.clock_timestamp();
  v_start  timestamptz;
  v_end    timestamptz;
  v_client integer := 0;
  v_total  integer := 0;
BEGIN
  IF p_form IS NULL OR p_client_hash = '*'
     OR p_window_seconds IS NULL OR p_window_seconds < 1
     OR p_max_per_client IS NULL OR p_max_total IS NULL THEN
    RAISE EXCEPTION 'invalid rate limit arguments';
  END IF;

  v_start := pg_catalog.to_timestamp(
    pg_catalog.floor(EXTRACT(epoch FROM v_now) / p_window_seconds) * p_window_seconds);
  v_end := v_start + pg_catalog.make_interval(secs => p_window_seconds);

  -- SKIP LOCKED: simultaneous calls must not wait on each other's cleanup.
  DELETE FROM public.form_rate_limits AS old
  WHERE old.ctid = ANY (ARRAY(
    SELECT r.ctid FROM public.form_rate_limits AS r
    WHERE r.expires_at < v_now
    FOR UPDATE SKIP LOCKED
  ));

  IF p_client_hash IS NOT NULL THEN
    INSERT INTO public.form_rate_limits AS r (form, client_hash, window_start, expires_at)
    VALUES (p_form, p_client_hash, v_start, v_end)
    ON CONFLICT (form, client_hash, window_start)
      DO UPDATE SET attempts = r.attempts + 1
    RETURNING r.attempts INTO v_client;
  END IF;

  -- An address over its own limit does not use up everyone else's total.
  IF v_client <= p_max_per_client THEN
    INSERT INTO public.form_rate_limits AS r (form, client_hash, window_start, expires_at)
    VALUES (p_form, '*', v_start, v_end)
    ON CONFLICT (form, client_hash, window_start)
      DO UPDATE SET attempts = r.attempts + 1
    RETURNING r.attempts INTO v_total;
  END IF;

  total_reached := v_total > p_max_total;
  allowed := v_client <= p_max_per_client AND NOT total_reached;
  retry_after := CASE WHEN allowed THEN 0
    ELSE GREATEST(1, pg_catalog.ceil(EXTRACT(epoch FROM v_end - v_now))::integer) END;
  RETURN NEXT;
END;
$$;

-- Supabase grants new functions to anon and authenticated by default.
REVOKE ALL ON FUNCTION public.check_form_rate_limit(text, text, integer, integer, integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.check_form_rate_limit(text, text, integer, integer, integer)
  TO service_role;

-- Make the function callable straight away rather than after a cache refresh.
NOTIFY pgrst, 'reload schema';
