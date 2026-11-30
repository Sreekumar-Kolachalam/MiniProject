-- College assistant (Step 5.1): who can read/write the knowledge base, re-indexing, kb_search.
--   psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -f supabase/tests/assistant.sql
\set ON_ERROR_STOP 1
\set QUIET 1
\pset tuples_only on
\pset format unaligned
begin;

create schema kbt;
create function kbt.check_eq(actual anyelement, expected anyelement, what text) returns void
language plpgsql as $$
begin
  if actual is distinct from expected then
    raise exception 'FAIL: % (expected %, got %)', what, expected, actual;
  end if;
  raise notice 'ok: %', what;
end;
$$;
create function kbt.login(p_user uuid) returns void language sql as $$
  select set_config('role', 'authenticated', true),
         set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
$$;
grant usage on schema kbt to authenticated;
grant execute on all functions in schema kbt to authenticated;

-- Start from an empty knowledge base (inside this transaction only; it is rolled back).
delete from public.kb_documents;
delete from public.announcements;

insert into public.colleges (id, university_id, name)
select 'c0000000-0000-0000-0000-0000000000c2', university_id, 'Other College (test)'
from public.colleges where id = '00000000-0000-0000-0000-000000000002';
insert into auth.users (id, email) values
  ('aaaaaaaa-0000-0000-0000-00000000000a', 'admin@t'),
  ('bbbbbbbb-0000-0000-0000-00000000000b', 'student@t'),
  ('cccccccc-0000-0000-0000-00000000000c', 'other@t');
update public.profiles set college_id = '00000000-0000-0000-0000-000000000002'
  where id in ('aaaaaaaa-0000-0000-0000-00000000000a', 'bbbbbbbb-0000-0000-0000-00000000000b');
update public.profiles set college_id = 'c0000000-0000-0000-0000-0000000000c2'
  where id = 'cccccccc-0000-0000-0000-00000000000c';
update public.profiles set role = 'admin' where id = 'aaaaaaaa-0000-0000-0000-00000000000a';

-- Admin adds a document: verified_by is the admin and an indexing job is queued.
select kbt.login('aaaaaaaa-0000-0000-0000-00000000000a');
insert into public.kb_documents (id, college_id, title, body, source_url)
values ('d0000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-000000000002',
        'About (test)', 'The principal of the institute is Dr. Test Person.', 'https://x.example/about');
reset role;
select kbt.check_eq((select verified_by from public.kb_documents where id = 'd0000000-0000-0000-0000-0000000000d1'),
  'aaaaaaaa-0000-0000-0000-00000000000a'::uuid, 'the admin who saved it is recorded as verifier');
select kbt.check_eq((select count(*) from public.jobs where type = 'ingest_kb_document'
  and target_id = 'd0000000-0000-0000-0000-0000000000d1' and status = 'queued'), 1::bigint, 'saving queues re-indexing');

-- Index it by hand (what the worker does) and add announcements.
insert into public.kb_chunks (document_id, chunk_no, text)
values ('d0000000-0000-0000-0000-0000000000d1', 0, 'The principal of the institute is Dr. Test Person.');
update public.kb_documents set status = 'indexed' where id = 'd0000000-0000-0000-0000-0000000000d1';
insert into public.announcements (college_id, title, body, author_id, state) values
  ('00000000-0000-0000-0000-000000000002', 'Principal meeting moved', 'The principal meets CSE students on Friday.', 'aaaaaaaa-0000-0000-0000-00000000000a', 'official'),
  ('00000000-0000-0000-0000-000000000002', 'Principal rumour', 'Unverified principal post.', 'bbbbbbbb-0000-0000-0000-00000000000b', 'unverified'),
  ('00000000-0000-0000-0000-000000000002', 'Principal fake news', 'Disputed principal post.', 'bbbbbbbb-0000-0000-0000-00000000000b', 'disputed');

-- A student of the same college can read and search it. Change request #12: trusted and unconfirmed
-- announcements are found (each with its trust level); disputed ones never.
select kbt.login('bbbbbbbb-0000-0000-0000-00000000000b');
select kbt.check_eq((select count(*) from public.kb_chunks), 1::bigint, 'a student reads their college''s chunks');
select kbt.check_eq(
  (select string_agg(kind || ':' || title || ':' || coalesce(trust, '-'), ', ' order by kind, title) from public.kb_search('00000000-0000-0000-0000-000000000002', 'Who is the principal?')),
  'announcement:Principal meeting moved:official, announcement:Principal rumour:unverified, document:About (test):-',
  'kb_search finds the document and official + unconfirmed posts (marked), never disputed ones');
select kbt.check_eq(
  (select count(*) from public.kb_search('00000000-0000-0000-0000-000000000002', 'principal hostel wifi')), 3::bigint, -- document + official + unconfirmed (disputed left out)
  'any query word is enough to be a candidate');
do $$
begin
  insert into public.kb_documents (college_id, title, body) values ('00000000-0000-0000-0000-000000000002', 'Fake doc', 'x');
  raise exception 'FAIL: student added a document';
exception when insufficient_privilege then
  raise notice 'ok: students cannot add documents';
end;
$$;
create temp table changed as select 0::bigint as n;
grant all on changed to authenticated;
with c as (update public.kb_documents set body = 'hacked' returning 1) update changed set n = (select count(*) from c);
select kbt.check_eq((select n from changed), 0::bigint, 'students cannot change documents');
reset role;

-- A student of another college sees nothing, even when asking for this college.
select kbt.login('cccccccc-0000-0000-0000-00000000000c');
select kbt.check_eq((select count(*) from public.kb_documents), 0::bigint, 'another college cannot read the documents');
select kbt.check_eq((select count(*) from public.kb_search('00000000-0000-0000-0000-000000000002', 'principal')
  where kind = 'document'), 0::bigint, 'another college cannot search them');
reset role;
select kbt.check_eq((select relrowsecurity from pg_class where oid = 'public.kb_chunks'::regclass), true, 'kb_chunks has RLS');

\echo 'All assistant checks passed.'
rollback;
