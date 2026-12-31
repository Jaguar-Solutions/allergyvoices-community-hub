-- Checks the rules in migrations/20261231000000_directory_listings.sql and
-- migrations/20261231010000_directory_review_reasons.sql.
-- Run on a throwaway database only, never on the live project. It needs the
-- roles, auth.uid() and has_role() that Supabase and the earlier migrations
-- provide, one admin (…a1) and one ordinary user (…b2). Ends with a rollback.
--   psql "$TEST_DB" -v ON_ERROR_STOP=1 -f supabase/tests/directory_listings.sql
BEGIN;

CREATE FUNCTION pg_temp.act_as(who text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-0000000000' || who)::text, true) $$;
CREATE FUNCTION pg_temp.item(id text, said text DEFAULT 'milk', checked text DEFAULT '2026-12-29') RETURNS jsonb LANGUAGE sql AS $$
  SELECT jsonb_build_object('evidence', '{}'::jsonb, 'listing', jsonb_build_object('id', id, 'name', id, 'origin', 'researched',
    'businessType', 'independent', 'locations', '[]'::jsonb,
    'resources', jsonb_build_array(jsonb_build_object('url', 'https://x.example', 'allergensNamed', said, 'checkedAt', checked)))) $$;
CREATE FUNCTION pg_temp.is(got anyelement, want anyelement, what text) RETURNS void LANGUAGE plpgsql AS $$
  BEGIN IF got IS DISTINCT FROM want THEN RAISE EXCEPTION 'FAILED %: got %, wanted %', what, got, want; END IF; RAISE NOTICE 'ok %', what; END $$;
CREATE FUNCTION pg_temp.fails(command text, wanted text, what text) RETURNS void LANGUAGE plpgsql AS $$
  BEGIN
    BEGIN EXECUTE command;
    EXCEPTION WHEN OTHERS THEN
      IF SQLERRM !~ wanted THEN RAISE EXCEPTION 'FAILED %: wrong error "%"', what, SQLERRM; END IF;
      RAISE NOTICE 'ok %', what; RETURN;
    END;
    RAISE EXCEPTION 'FAILED %: it was allowed', what;
  END $$;

SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('a1');
SELECT pg_temp.is(public.import_directory_listings('testville', jsonb_build_array(pg_temp.item('ann'), pg_temp.item('bob'), pg_temp.item('cat'))),
  '{"total":3,"added":3,"changed":0,"missing":0}'::jsonb, 'first import');
UPDATE public.directory_listings SET status = 'approved' WHERE metro = 'testville' AND id IN ('ann', 'bob');
UPDATE public.directory_listings SET status = 'rejected', note = 'closed' WHERE metro = 'testville' AND id = 'cat';
SELECT pg_temp.is((SELECT reviewed_by::text FROM public.directory_listings WHERE metro = 'testville' AND id = 'ann'), '00000000-0000-0000-0000-0000000000a1', 'the reviewer is recorded');

SELECT pg_temp.is(public.import_directory_listings('testville', jsonb_build_array(pg_temp.item('ann', 'milk', '2027-01-30'), pg_temp.item('bob', 'milk, egg'), pg_temp.item('cat', 'egg'))),
  '{"total":3,"added":0,"changed":2,"missing":0}'::jsonb, 'second import counts changes');
SELECT pg_temp.is((SELECT string_agg(id || ' ' || status || ' ' || approval_lapsed || ' ' || content_version, ', ' ORDER BY id) FROM public.directory_listings WHERE metro = 'testville'),
  'ann approved false 1, bob pending true 2, cat rejected false 2', 'a new check date keeps approval, new details withdraw it, a rejection stays');

UPDATE public.directory_listings SET status = 'approved' WHERE metro = 'testville' AND id = 'bob' AND content_version = 1;
SELECT pg_temp.is((SELECT status FROM public.directory_listings WHERE metro = 'testville' AND id = 'bob'), 'pending', 'an old page cannot approve new details');
UPDATE public.directory_listings SET listing = pg_temp.item('ann', 'nothing')->'listing', status = 'approved' WHERE metro = 'testville' AND id = 'ann';
SELECT pg_temp.is((SELECT status FROM public.directory_listings WHERE metro = 'testville' AND id = 'ann'), 'pending', 'details and approval cannot change together');
INSERT INTO public.directory_listings (metro, id, listing, status) VALUES ('testville', 'dan', pg_temp.item('dan')->'listing', 'approved');
SELECT pg_temp.is((SELECT status FROM public.directory_listings WHERE metro = 'testville' AND id = 'dan'), 'pending', 'a new row cannot arrive approved');

SELECT pg_temp.is((public.import_directory_listings('testville', jsonb_build_array(pg_temp.item('ann'), pg_temp.item('bob'), pg_temp.item('dan')))->>'missing')::int, 1, 'a missing row is counted');
SELECT pg_temp.is((SELECT in_latest_import::text || ' ' || status FROM public.directory_listings WHERE metro = 'testville' AND id = 'cat'), 'false rejected', 'and kept with its review');
SELECT pg_temp.is((SELECT review_reasons FROM public.directory_listings WHERE metro = 'testville' AND id = 'ann'), NULL::text[], 'a file without reasons counts as not assessed');
SELECT public.import_directory_listings('testville', jsonb_build_array(pg_temp.item('ann') || '{"reasons":[]}', pg_temp.item('bob') || '{"reasons":["random","own-claim"]}', pg_temp.item('dan') || '{"reasons":"none"}'));
SELECT pg_temp.is((SELECT string_agg(id || ' ' || coalesce(review_reasons::text, 'null'), ', ' ORDER BY id) FROM public.directory_listings WHERE metro = 'testville' AND in_latest_import),
  'ann {}, bob {random,own-claim}, dan null', 'reasons are stored, and a malformed one counts as not assessed');
UPDATE public.directory_listings SET status = 'needs_fix', note = 'milk missing' WHERE metro = 'testville' AND id = 'bob';
SELECT public.import_directory_listings('testville', jsonb_build_array(pg_temp.item('ann') || '{"reasons":["random"]}', pg_temp.item('bob') || '{"reasons":[]}', pg_temp.item('dan') || '{"reasons":[]}'));
SELECT pg_temp.is((SELECT string_agg(id || ' ' || review_reasons::text, ', ' ORDER BY id) FROM public.directory_listings WHERE metro = 'testville' AND in_latest_import),
  'ann {random}, bob {random}, dan {}', 'a random check that found a problem stays one after an import');
UPDATE public.directory_listings SET status = 'approved', note = NULL WHERE metro = 'testville' AND id = 'bob';
SELECT public.import_directory_listings('testville', jsonb_build_array(pg_temp.item('ann') || '{"reasons":[]}', pg_temp.item('bob') || '{"reasons":[]}', pg_temp.item('dan') || '{"reasons":[]}'));
SELECT pg_temp.is((SELECT string_agg(id || ' ' || review_reasons::text, ', ' ORDER BY id) FROM public.directory_listings WHERE metro = 'testville' AND in_latest_import),
  'ann {random}, bob {}, dan {}', 'and ends once a person approves it');
SELECT public.import_directory_listings('bigtown', (SELECT jsonb_agg(pg_temp.item('r' || n)) FROM generate_series(1, 12) n));
SELECT pg_temp.fails($q$SELECT public.import_directory_listings('bigtown', jsonb_build_array(pg_temp.item('r1')))$q$, 'missing 11 of the 12', 'a file that lost most rows is refused');
SELECT pg_temp.is((SELECT count(*)::int FROM public.directory_listings WHERE metro = 'bigtown' AND in_latest_import), 12, 'and changes nothing');

SELECT pg_temp.fails($q$UPDATE public.directory_listings SET status = 'needs_fix', note = ' ' WHERE metro = 'testville' AND id = 'ann'$q$, 'note_given', 'a fix needs a reason');
SELECT pg_temp.fails($q$UPDATE public.directory_listings SET status = 'approved', note = 'wrong' WHERE metro = 'testville' AND id = 'ann'$q$, 'approved_clean', 'a written problem cannot be approved');
SELECT pg_temp.fails($q$SELECT public.import_directory_listings('testville', '[]')$q$, 'no listings', 'an empty file');
SELECT pg_temp.fails($q$SELECT public.import_directory_listings('testville', NULL)$q$, 'no listings', 'no file');
SELECT pg_temp.fails($q$INSERT INTO public.directory_listings (metro, id, listing) VALUES ('testville', 'eve', jsonb_set(pg_temp.item('eve')->'listing', '{origin}', '"joined"'))$q$, 'shape', 'a participating claim');
SELECT pg_temp.fails($q$INSERT INTO public.directory_listings (metro, id, listing) VALUES ('testville', 'eve', (pg_temp.item('eve')->'listing') - 'origin')$q$, 'shape', 'a missing origin');
SELECT pg_temp.fails($q$DELETE FROM public.directory_listings$q$, 'permission denied', 'nobody deletes reviews through the API');

SELECT pg_temp.act_as('b2');
SELECT pg_temp.is((SELECT count(*)::int FROM public.directory_listings), 0, 'an ordinary user sees nothing');
SELECT pg_temp.fails($q$SELECT public.import_directory_listings('testville', jsonb_build_array(pg_temp.item('zed')))$q$, 'Only an admin', 'an ordinary user cannot import');
SELECT pg_temp.fails($q$INSERT INTO public.directory_listings (metro, id, listing) VALUES ('testville', 'zed', pg_temp.item('zed')->'listing')$q$, 'row-level security', 'an ordinary user cannot add');
SET LOCAL ROLE anon;
SELECT pg_temp.fails($q$SELECT 1 FROM public.directory_listings$q$, 'permission denied', 'a visitor cannot read');
SELECT pg_temp.fails($q$SELECT public.import_directory_listings('testville', '[]')$q$, 'permission denied', 'a visitor cannot import');
RESET ROLE;
DELETE FROM auth.users WHERE id = '00000000-0000-0000-0000-0000000000a1';
SELECT pg_temp.is((SELECT count(*)::int FROM public.directory_listings WHERE reviewed_by IS NOT NULL), 0, 'an account can still be deleted');
ROLLBACK;
