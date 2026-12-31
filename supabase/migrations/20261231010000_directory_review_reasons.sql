-- Review by exception.
--
-- Automatic checks cover most researched restaurants. A person looks only at
-- the ones those checks cannot settle, and at a random few in each metro area.
--
-- review_reasons says why a person is needed:
--   NULL   nobody has assessed this row, so it needs a person;
--   {}     every automatic check passed;
--   {...}  the reasons, for example 'read-by-eye' or 'random'.
-- NULL is the default on purpose, so a row can never count as checked by accident.
-- "Passed automatic checks" is never stored as an approval.

ALTER TABLE public.directory_listings ADD COLUMN IF NOT EXISTS review_reasons text[];

CREATE OR REPLACE FUNCTION public.import_directory_listings(_metro text, _rows jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  _total integer;
  _current integer;
  _gone integer;
  _added integer;
  _changed integer;
  _before jsonb;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'Only an admin can import listings' USING ERRCODE = '42501';
  END IF;
  IF jsonb_typeof(_rows) IS DISTINCT FROM 'array' OR jsonb_array_length(_rows) = 0 THEN
    RAISE EXCEPTION 'The file has no listings';
  END IF;
  _total := jsonb_array_length(_rows);

  PERFORM pg_advisory_xact_lock(hashtext('directory_listings:' || _metro));

  SELECT coalesce(jsonb_object_agg(d.id, d.content_version), '{}'::jsonb) INTO _before
    FROM public.directory_listings d WHERE d.metro = _metro;

  SELECT count(*) INTO _current
    FROM public.directory_listings d WHERE d.metro = _metro AND d.in_latest_import;
  SELECT count(*) INTO _gone
    FROM public.directory_listings d
    WHERE d.metro = _metro AND d.in_latest_import
      AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(_rows) r WHERE r.value->'listing'->>'id' = d.id);
  -- A half-finished or wrong file would quietly empty the directory.
  IF _gone >= 3 AND _gone * 4 > _current THEN
    RAISE EXCEPTION 'This file is missing % of the % restaurants already here. Nothing was changed.', _gone, _current;
  END IF;

  INSERT INTO public.directory_listings AS d (metro, id, listing, evidence, review_reasons)
  SELECT _metro, r.value->'listing'->>'id', r.value->'listing', coalesce(r.value->'evidence', '{}'::jsonb),
         -- A file that does not give reasons has not been assessed.
         CASE WHEN jsonb_typeof(r.value->'reasons') = 'array'
              THEN ARRAY(SELECT jsonb_array_elements_text(r.value->'reasons')) END
    FROM jsonb_array_elements(_rows) r
  ON CONFLICT (metro, id) DO UPDATE
    SET listing = excluded.listing, evidence = excluded.evidence,
        in_latest_import = true,
        -- A random check stays a random check until a person approves it. Otherwise a
        -- later import could pick others, and a mistake found here would stop counting.
        review_reasons = CASE
          WHEN 'random' = ANY (d.review_reasons) AND d.status <> 'approved'
               AND NOT 'random' = ANY (coalesce(excluded.review_reasons, '{}'))
          THEN array_append(excluded.review_reasons, 'random')
          ELSE excluded.review_reasons END;

  UPDATE public.directory_listings d SET in_latest_import = false
    WHERE d.metro = _metro AND d.in_latest_import
      AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(_rows) r WHERE r.value->'listing'->>'id' = d.id);

  SELECT count(*) FILTER (WHERE NOT _before ? d.id),
         count(*) FILTER (WHERE _before ? d.id AND (_before->>d.id)::integer <> d.content_version)
    INTO _added, _changed
    FROM public.directory_listings d WHERE d.metro = _metro;

  RETURN jsonb_build_object('total', _total, 'added', _added, 'changed', _changed, 'missing', _gone);
END;
$$;

REVOKE ALL ON FUNCTION public.import_directory_listings(text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.import_directory_listings(text, jsonb) TO authenticated;
