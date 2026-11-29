-- Search + example answer tests (Step 3.4). Plain SQL; rolls back.
--   psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -f supabase/tests/search.sql
\set ON_ERROR_STOP 1
\set QUIET 1
\pset tuples_only on
\pset format unaligned
begin;

create schema se;
create function se.check_eq(actual anyelement, expected anyelement, what text) returns void
language plpgsql as $$
begin
  if actual is distinct from expected then
    raise exception 'FAIL: % (expected %, got %)', what, expected, actual;
  end if;
  raise notice 'ok: %', what;
end;
$$;
create function se.login(p_user uuid) returns void language sql as $$
  select set_config('role', 'authenticated', true),
         set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
$$;
grant usage on schema se to authenticated;
grant execute on all functions in schema se to authenticated;

insert into auth.users (id, email) values
  ('aaaaaaaa-0000-0000-0000-00000000000a', 'a@t'), ('bbbbbbbb-0000-0000-0000-00000000000b', 'b@t'),
  ('eeeeeeee-0000-0000-0000-00000000000e', 'rep@t');
update public.profiles set college_id = '00000000-0000-0000-0000-000000000002', name = 'Asha'
  where id = 'aaaaaaaa-0000-0000-0000-00000000000a';
update public.profiles set college_id = '00000000-0000-0000-0000-000000000002' where id <> 'aaaaaaaa-0000-0000-0000-00000000000a';
update public.profiles set role = 'rep' where id = 'eeeeeeee-0000-0000-0000-00000000000e';

create temp table t as
  select t.id, t.unit_id from public.syllabus_topics t join public.syllabus_units u on u.id = t.unit_id
  where u.subject_id = '00000000-0000-0000-0000-000000000004' and t.name = 'Empirical Estimation Models';
grant select on t to authenticated;

insert into public.papers (id, subject_id, year, exam_type, file_path, file_hash, uploader_id, status) values
  ('a0000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000004', 2025, 'regular', 'p.pdf', 'h-p', 'aaaaaaaa-0000-0000-0000-00000000000a', 'done');
insert into public.questions (id, paper_id, q_no, part, text, marks, unit_id, topic_id) values
  ('a0000000-0000-0000-0000-0000000000b1', 'a0000000-0000-0000-0000-0000000000a1', '10', 'b', 'Explain COCOMO II model.', 10, (select unit_id from t), (select id from t)),
  ('a0000000-0000-0000-0000-0000000000b2', 'a0000000-0000-0000-0000-0000000000a1', '9', 'a', 'Explain the waterfall model with a neat diagram.', 10, null, null),
  ('a0000000-0000-0000-0000-0000000000b3', 'a0000000-0000-0000-0000-0000000000a1', '10', 'a', 'Compare COCOMO and function point estimation in detail with an example.', 10, (select unit_id from t), (select id from t));
insert into public.notes (id, subject_id, unit_id, topic_id, uploader_id, file_path, file_hash, title, content_text, visibility, status) values
  ('a0000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-000000000004', (select unit_id from t), (select id from t),
   'aaaaaaaa-0000-0000-0000-00000000000a', 'n1.pdf', 'h-n1', 'COCOMO II cheat sheet', 'Basic, intermediate and detailed COCOMO.', 'shared', 'done'),
  ('a0000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-000000000004', null, null,
   'aaaaaaaa-0000-0000-0000-00000000000a', 'n2.pdf', 'h-n2', 'My private COCOMO scribbles', 'cocomo', 'private', 'done');

-- Student B searches "cocomo".
select se.login('bbbbbbbb-0000-0000-0000-00000000000b');
create temp table r as select * from public.search_content('cocomo');
grant select on r to authenticated;
select se.check_eq((select count(*) from r where kind = 'question'), 2::bigint, 'both COCOMO questions are found');
select se.check_eq((select count(*) from r where id = 'a0000000-0000-0000-0000-0000000000b2'), 0::bigint, 'unrelated questions are not');
select se.check_eq((select count(*) from r where kind = 'note'), 1::bigint, 'the shared note is found');
select se.check_eq((select count(*) from r where id = 'a0000000-0000-0000-0000-0000000000c2'), 0::bigint, 'someone else''s private note is never found');
select se.check_eq((select title from r where kind = 'topic'), 'Empirical Estimation Models', 'the syllabus topic is found through its keyword');
select se.check_eq((select source from r where kind = 'question' limit 1), '2025 regular paper', 'results show their source');
select se.check_eq(
  (select id from r where kind = 'question' order by score desc limit 1),
  'a0000000-0000-0000-0000-0000000000b1'::uuid, 'the short exact question ranks above the long one');
select se.check_eq((select count(*) from public.search_content('cocomo', null, null, null, array['note'])), 1::bigint, 'type filter: notes only');
select se.check_eq((select count(*) from public.search_content('cocomo', null, '11111111-1111-1111-1111-111111111111')), 0::bigint, 'subject filter');
select se.check_eq((select count(*) from public.search_content('cocomo', null, null, 1)), 0::bigint, 'unit filter (COCOMO is unit 5)');
select se.check_eq((select count(*) from public.search_content('empirical estimation models') where kind = 'topic' and title = 'Empirical Estimation Models'), 1::bigint, 'multi-word queries find the topic');

-- Example answers: reps add, students read and vote.
do $$
begin
  insert into public.example_answers (question_id, body) values ('a0000000-0000-0000-0000-0000000000b1', 'A student answer that is long enough.');
  raise exception 'FAIL: student added an example answer';
exception when insufficient_privilege then
  raise notice 'ok: students cannot add example answers';
end;
$$;
select se.login('eeeeeeee-0000-0000-0000-00000000000e');
insert into public.example_answers (id, question_id, body)
values ('a0000000-0000-0000-0000-0000000000d1', 'a0000000-0000-0000-0000-0000000000b1',
        'COCOMO II has three sub-models: application composition, early design and post-architecture...');
select se.login('bbbbbbbb-0000-0000-0000-00000000000b');
select se.check_eq((select count(*) from public.example_answers), 1::bigint, 'students can read example answers');
insert into public.votes (target_type, target_id, value) values ('answer', 'a0000000-0000-0000-0000-0000000000d1', 1);
select se.check_eq((select upvotes from public.example_answers), 1, 'votes update the answer''s score');

reset role;
\echo 'All search checks passed.'
rollback;
