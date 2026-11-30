-- Review queue tests (Step 1.3). Plain SQL; rolls back.
--   psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -f supabase/tests/review_queue.sql
\set ON_ERROR_STOP 1
\set QUIET 1
\pset tuples_only on
\pset format unaligned
begin;

create schema rq_test;
create function rq_test.check_eq(actual anyelement, expected anyelement, what text) returns void
language plpgsql as $$
begin
  if actual is distinct from expected then
    raise exception 'FAIL: % (expected %, got %)', what, expected, actual;
  end if;
  raise notice 'ok: %', what;
end;
$$;
create function rq_test.login(p_user uuid) returns void language sql as $$
  select set_config('role', 'authenticated', true),
         set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
$$;
grant usage on schema rq_test to authenticated;
grant execute on all functions in schema rq_test to authenticated;

insert into auth.users (id, email) values
  ('aaaaaaaa-0000-0000-0000-00000000000a', 'student@test.local'),
  ('dddddddd-0000-0000-0000-00000000000d', 'admin@test.local');
update public.profiles set role = 'admin' where id = 'dddddddd-0000-0000-0000-00000000000d';

insert into public.papers (id, subject_id, year, exam_type, file_path, file_hash, uploader_id)
values ('eeeeeeee-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-000000000004', 2025, 'regular',
        'x.pdf', 'review-test-hash', 'aaaaaaaa-0000-0000-0000-00000000000a');
insert into public.questions (id, paper_id, q_no, part, text, marks, module_no, needs_review) values
  ('eeeeeeee-0000-0000-0000-0000000000a1', 'eeeeeeee-0000-0000-0000-0000000000e1', '9', 'a',
   'Explain the Putnam resource allocation model.', 10, 5, true);

create temp table cocomo as
  select t.id from public.syllabus_topics t
  join public.syllabus_units u on u.id = t.unit_id
  where u.subject_id = '00000000-0000-0000-0000-000000000004' and t.name = 'Empirical Estimation Models';
grant select on cocomo to authenticated;

-- A student can't see or use the queue.
select rq_test.login('aaaaaaaa-0000-0000-0000-00000000000a');
do $$
begin
  perform * from public.review_queue();
  raise exception 'FAIL: student read the review queue';
exception when insufficient_privilege then
  raise notice 'ok: students cannot read the review queue';
end;
$$;
do $$
begin
  perform public.fix_question_tag('eeeeeeee-0000-0000-0000-0000000000a1', (select id from cocomo));
  raise exception 'FAIL: student fixed a tag';
exception when insufficient_privilege then
  raise notice 'ok: students cannot fix tags';
end;
$$;

-- The admin sees the question and fixes it, adding a keyword.
select rq_test.login('dddddddd-0000-0000-0000-00000000000d');
select rq_test.check_eq((select count(*) from public.review_queue()
  where question_id = 'eeeeeeee-0000-0000-0000-0000000000a1'), 1::bigint, 'admin sees the question in the queue');
select public.fix_question_tag('eeeeeeee-0000-0000-0000-0000000000a1', (select id from cocomo), '  Putnam ');
reset role;

select rq_test.check_eq((select topic_id from public.questions where id = 'eeeeeeee-0000-0000-0000-0000000000a1'),
  (select id from cocomo), 'fix saves the topic');
select rq_test.check_eq((select (unit_id is not null and tag_method = 'manual' and tag_confidence = 1 and not needs_review)
  from public.questions where id = 'eeeeeeee-0000-0000-0000-0000000000a1'), true, 'fix sets unit, manual method, leaves the queue');
select rq_test.check_eq((select 'putnam' = any (keywords) from public.syllabus_topics where id = (select id from cocomo)),
  true, 'keyword is added (trimmed, lower case)');

select rq_test.login('dddddddd-0000-0000-0000-00000000000d');
select public.fix_question_tag('eeeeeeee-0000-0000-0000-0000000000a1', (select id from cocomo), 'putnam');
reset role;
select rq_test.check_eq((select cardinality(array_positions(keywords, 'putnam')) from public.syllabus_topics
  where id = (select id from cocomo)), 1, 'keyword is not added twice');

-- A topic from another subject is refused.
insert into public.subjects (id, university_id, code, name, scheme_year, branch, semester)
values ('ffffffff-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-000000000001', 'TEST999', 'Other (test only)', 2022, 'CSE', 5);
insert into public.syllabus_units (id, subject_id, unit_no, title)
values ('ffffffff-0000-0000-0000-0000000000f2', 'ffffffff-0000-0000-0000-0000000000f1', 1, 'Other unit');
insert into public.syllabus_topics (id, unit_id, name)
values ('ffffffff-0000-0000-0000-0000000000f3', 'ffffffff-0000-0000-0000-0000000000f2', 'Other topic');
select rq_test.login('dddddddd-0000-0000-0000-00000000000d');
do $$
begin
  perform public.fix_question_tag('eeeeeeee-0000-0000-0000-0000000000a1', 'ffffffff-0000-0000-0000-0000000000f3');
  raise exception 'FAIL: topic from another subject was accepted';
exception when invalid_parameter_value then
  raise notice 'ok: topics from another subject are refused';
end;
$$;
reset role;

\echo 'All review queue checks passed.'
rollback;
