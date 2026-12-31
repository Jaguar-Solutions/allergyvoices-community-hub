-- Researched restaurant listings, one row per restaurant per metro area.
--
-- These are restaurants we found, not restaurants that joined. They stay out of
-- public.restaurants, which holds what restaurants told us themselves.
--
-- Nothing here is public. An admin compares each row with the restaurant's own
-- source, and approved rows are exported to a static file that the website
-- serves. The browser of a visitor never reads this table.
--
-- The rule that matters: an approval covers the exact details a person looked
-- at. If a later import changes them, the row goes back to pending. That is
-- enforced here, not in the admin page.

CREATE TABLE IF NOT EXISTS public.directory_listings (
  metro            text NOT NULL,
  id               text NOT NULL,

  -- What a visitor would see, and wording kept only to help the reviewer.
  listing          jsonb NOT NULL,
  evidence         jsonb NOT NULL DEFAULT '{}'::jsonb,

  name             text GENERATED ALWAYS AS (listing->>'name') STORED,
  business_type    text GENERATED ALWAYS AS (listing->>'businessType') STORED,

  -- Goes up when the reviewed details change. The admin page sends the version it
  -- showed, so a page left open cannot approve details nobody read.
  content_version  integer NOT NULL DEFAULT 1,
  -- False when the latest import no longer had this restaurant.
  in_latest_import boolean NOT NULL DEFAULT true,

  status           text NOT NULL DEFAULT 'pending',
  note             text,
  reviewed_at      timestamptz,
  reviewed_by      uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  -- Set when an import changed a row that had been approved.
  approval_lapsed  boolean NOT NULL DEFAULT false,

  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),

  PRIMARY KEY (metro, id),
  CONSTRAINT directory_listings_metro CHECK (metro ~ '^[a-z][a-z0-9-]{1,39}$'),
  CONSTRAINT directory_listings_id CHECK (id ~ '^[a-z0-9][a-z0-9-]{0,79}$'),
  CONSTRAINT directory_listings_status CHECK (status IN ('pending', 'approved', 'needs_fix', 'rejected')),
  CONSTRAINT directory_listings_note_length CHECK (note IS NULL OR char_length(note) <= 2000),
  CONSTRAINT directory_listings_note_given
    CHECK (status NOT IN ('needs_fix', 'rejected') OR char_length(btrim(coalesce(note, ''))) > 0),
  -- An approved row cannot also carry a written problem.
  CONSTRAINT directory_listings_approved_clean
    CHECK (status <> 'approved' OR note IS NULL),
  -- A researched restaurant is never recorded as taking part.
  -- "IS TRUE" matters: a CHECK passes on NULL, so a missing field would slip by.
  CONSTRAINT directory_listings_shape CHECK (
    (listing->>'origin' = 'researched'
      AND listing->>'id' = id
      AND char_length(listing->>'name') > 0
      AND jsonb_typeof(listing->'resources') = 'array'
      AND jsonb_typeof(listing->'locations') = 'array') IS TRUE
  )
);

ALTER TABLE public.directory_listings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.directory_listings FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.directory_listings TO authenticated;

DROP POLICY IF EXISTS "Admins manage directory listings" ON public.directory_listings;
CREATE POLICY "Admins manage directory listings"
  ON public.directory_listings FOR ALL
  TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- The details a reviewer vouches for. The date and file format of our last
-- automatic link check are left out, so a routine re-check keeps approvals.
CREATE OR REPLACE FUNCTION public.directory_reviewed_details(_listing jsonb, _evidence jsonb)
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT jsonb_build_object(
    'listing', _listing - 'resources',
    'resources', (
      SELECT jsonb_agg(r.value - 'checkedAt' - 'format' ORDER BY r.ordinality)
      FROM jsonb_array_elements(_listing->'resources') WITH ORDINALITY AS r
    ),
    'evidence', _evidence
  )
$$;

CREATE OR REPLACE FUNCTION public.directory_listings_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    -- Every row starts unreviewed, whatever the caller sent.
    NEW.status := 'pending';
    NEW.note := NULL;
    NEW.reviewed_at := NULL;
    NEW.reviewed_by := NULL;
    NEW.approval_lapsed := false;
    NEW.content_version := 1;
    RETURN NEW;
  END IF;

  NEW.metro := OLD.metro;
  NEW.id := OLD.id;
  NEW.created_at := OLD.created_at;
  NEW.updated_at := now();
  NEW.content_version := OLD.content_version;
  NEW.approval_lapsed := OLD.approval_lapsed;
  NEW.reviewed_at := OLD.reviewed_at;
  -- Clearing is allowed so that deleting an account does not fail.
  IF NEW.reviewed_by IS NOT NULL THEN
    NEW.reviewed_by := OLD.reviewed_by;
  END IF;

  IF public.directory_reviewed_details(NEW.listing, NEW.evidence)
     IS DISTINCT FROM public.directory_reviewed_details(OLD.listing, OLD.evidence) THEN
    NEW.content_version := OLD.content_version + 1;
    -- A rejection is a decision about the restaurant, so it stays.
    IF OLD.status <> 'rejected' THEN
      NEW.status := 'pending';
      NEW.approval_lapsed := OLD.approval_lapsed OR OLD.status = 'approved';
    ELSE
      NEW.status := OLD.status;
    END IF;
    -- Keep the note: it says what the last reviewer asked for.
    NEW.note := OLD.note;
  ELSIF NEW.status IS DISTINCT FROM OLD.status OR NEW.note IS DISTINCT FROM OLD.note THEN
    NEW.reviewed_at := now();
    NEW.reviewed_by := auth.uid();
    IF NEW.status <> 'pending' THEN
      NEW.approval_lapsed := false;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS directory_listings_guard ON public.directory_listings;
CREATE TRIGGER directory_listings_guard
  BEFORE INSERT OR UPDATE ON public.directory_listings
  FOR EACH ROW EXECUTE FUNCTION public.directory_listings_guard();

-- Loads one metro area's file in a single transaction. Runs as the caller, so
-- the admin policy above decides who may use it. Never deletes a row: one that
-- is missing from the file is marked, and its review is kept.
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

  INSERT INTO public.directory_listings AS d (metro, id, listing, evidence)
  SELECT _metro, r.value->'listing'->>'id', r.value->'listing', coalesce(r.value->'evidence', '{}'::jsonb)
    FROM jsonb_array_elements(_rows) r
  ON CONFLICT (metro, id) DO UPDATE
    SET listing = excluded.listing, evidence = excluded.evidence, in_latest_import = true;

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

REVOKE ALL ON FUNCTION public.directory_reviewed_details(jsonb, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.directory_listings_guard() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.import_directory_listings(text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.directory_reviewed_details(jsonb, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.import_directory_listings(text, jsonb) TO authenticated;
