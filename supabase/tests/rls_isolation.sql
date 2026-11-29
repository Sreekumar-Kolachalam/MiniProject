-- RLS isolation tests. Plain SQL (not pgTAP): any failed check raises an
-- exception, and the whole run is rolled back so nothing is left behind.
--
-- Run against the local Supabase database after `supabase db reset`:
--   psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" \
--     -v ON_ERROR_STOP=1 -f supabase/tests/rls_isolation.sql
--
-- "Logging in" as a user = switching to the `authenticated` role and setting
-- the JWT claims, which is exactly what PostgREST does for each request.
--
-- Users:
--   A, B : students at the seeded VTU college
--   C    : student at a different university
-- Needs seed.sql (VTU college ...0002, subject BCS501 ...0004).

\set ON_ERROR_STOP 1
\set QUIET 1
\pset tuples_only on
\pset format unaligned
begin;

-- ---------------------------------------------------------------------------
-- Test helpers (rolled back with everything else)
-- ---------------------------------------------------------------------------
create schema rls_test;
grant usage on schema rls_test to authenticated;

create function rls_test.login(p_user uuid) returns void
language sql as $$
  select set_config('role', 'authenticated', true),
         set_config('request.jwt.claims',
                    json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
$$;

create function rls_test.check_eq(actual bigint, expected bigint, what text) returns void
language plpgsql as $$
begin
  if actual is distinct from expected then
    raise exception 'FAIL: % (expected %, got %)', what, expected, actual;
  end if;
  raise notice 'ok: %', what;
end;
$$;
grant execute on all functions in schema rls_test to authenticated;

-- ---------------------------------------------------------------------------
-- Fixtures (as postgres, RLS bypassed)
-- ---------------------------------------------------------------------------
insert into auth.users (id, email, raw_user_meta_data) values
  ('aaaaaaaa-0000-0000-0000-00000000000a', 'a@test.local', '{"name": "User A"}'),
  ('bbbbbbbb-0000-0000-0000-00000000000b', 'b@test.local', '{"name": "User B"}'),
  ('cccccccc-0000-0000-0000-00000000000c', 'c@test.local', '{"name": "User C"}');

insert into public.universities (id, name, short_name) values
  ('99999999-0000-0000-0000-000000000001', 'Other University', 'OTHER');
insert into public.colleges (id, university_id, name) values
  ('99999999-0000-0000-0000-000000000002', '99999999-0000-0000-0000-000000000001', 'Other College');

update public.profiles set college_id = '00000000-0000-0000-0000-000000000002'
  where id in ('aaaaaaaa-0000-0000-0000-00000000000a', 'bbbbbbbb-0000-0000-0000-00000000000b');
update public.profiles set college_id = '99999999-0000-0000-0000-000000000002'
  where id = 'cccccccc-0000-0000-0000-00000000000c';

-- One exam / plan / task / confidence / notification each for A and B.
insert into public.exams (user_id, subject_id, exam_date) values
  ('aaaaaaaa-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000004', '2027-01-15'),
  ('bbbbbbbb-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-000000000004', '2027-01-15');

insert into public.study_plans (id, user_id, subject_id) values
  ('aaaaaaaa-0000-0000-0000-0000000000a1', 'aaaaaaaa-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000004'),
  ('bbbbbbbb-0000-0000-0000-0000000000b1', 'bbbbbbbb-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-000000000004');

insert into public.plan_tasks (plan_id, date, minutes, kind) values
  ('aaaaaaaa-0000-0000-0000-0000000000a1', '2027-01-01', 60, 'study'),
  ('bbbbbbbb-0000-0000-0000-0000000000b1', '2027-01-01', 60, 'study');

insert into public.topic_confidence (user_id, topic_id, score)
select u, (select id from public.syllabus_topics order by name limit 1), 3
from unnest(array['aaaaaaaa-0000-0000-0000-00000000000a',
                  'bbbbbbbb-0000-0000-0000-00000000000b']::uuid[]) as u;

insert into public.notifications (user_id, type) values
  ('aaaaaaaa-0000-0000-0000-00000000000a', 'test'),
  ('bbbbbbbb-0000-0000-0000-00000000000b', 'test');

-- Papers: B has one shared and one private; C has one private.
insert into public.papers (id, subject_id, year, exam_type, file_path, file_hash, uploader_id, visibility) values
  ('bbbbbbbb-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-000000000004', 2024, 'regular', 'b/shared.pdf',  'hash-b-shared',  'bbbbbbbb-0000-0000-0000-00000000000b', 'shared'),
  ('bbbbbbbb-0000-0000-0000-0000000000f2', '00000000-0000-0000-0000-000000000004', 2024, 'regular', 'b/private.pdf', 'hash-b-private', 'bbbbbbbb-0000-0000-0000-00000000000b', 'private'),
  ('cccccccc-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-000000000004', 2023, 'regular', 'c/private.pdf', 'hash-c-private', 'cccccccc-0000-0000-0000-00000000000c', 'private');

insert into public.questions (paper_id, q_no, text) values
  ('bbbbbbbb-0000-0000-0000-0000000000f1', '1a', 'shared question'),
  ('bbbbbbbb-0000-0000-0000-0000000000f2', '1a', 'private question');

-- ---------------------------------------------------------------------------
-- As user A
-- ---------------------------------------------------------------------------
select rls_test.login('aaaaaaaa-0000-0000-0000-00000000000a');

select rls_test.check_eq((select count(*) from public.exams), 1, 'A sees only own exam');
select rls_test.check_eq((select count(*) from public.exams
  where user_id = 'bbbbbbbb-0000-0000-0000-00000000000b'), 0, 'A cannot read B exam');

select rls_test.check_eq((select count(*) from public.study_plans), 1, 'A sees only own plan');
select rls_test.check_eq((select count(*) from public.study_plans
  where id = 'bbbbbbbb-0000-0000-0000-0000000000b1'), 0, 'A cannot read B plan');
select rls_test.check_eq((select count(*) from public.plan_tasks
  where plan_id = 'bbbbbbbb-0000-0000-0000-0000000000b1'), 0, 'A cannot read B plan tasks');

select rls_test.check_eq((select count(*) from public.topic_confidence), 1, 'A sees only own topic confidence');
select rls_test.check_eq((select count(*) from public.notifications), 1, 'A sees only own notifications');

select rls_test.check_eq((select count(*) from public.papers
  where id = 'bbbbbbbb-0000-0000-0000-0000000000f2'), 0, 'A cannot read B private paper');
select rls_test.check_eq((select count(*) from public.papers
  where id = 'bbbbbbbb-0000-0000-0000-0000000000f1'), 1, 'A can read B shared paper (same university)');
select rls_test.check_eq((select count(*) from public.questions), 1,
  'A sees questions of the shared paper only');

-- Writes into B's data must fail or touch nothing.
do $$
begin
  insert into public.exams (user_id, subject_id, exam_date)
  values ('bbbbbbbb-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-000000000004', '2027-02-01');
  raise exception 'FAIL: A inserted an exam for B';
exception when insufficient_privilege then
  raise notice 'ok: A cannot insert an exam for B';
end;
$$;

do $$
begin
  insert into public.plan_tasks (plan_id, date, minutes, kind)
  values ('bbbbbbbb-0000-0000-0000-0000000000b1', '2027-01-02', 30, 'revision');
  raise exception 'FAIL: A added a task to B plan';
exception when insufficient_privilege then
  raise notice 'ok: A cannot add tasks to B plan';
end;
$$;

with changed as (
  update public.plan_tasks set done = true
  where plan_id = 'bbbbbbbb-0000-0000-0000-0000000000b1' returning 1
)
select rls_test.check_eq((select count(*) from changed), 0, 'A cannot update B plan tasks');

with changed as (
  delete from public.papers where id = 'bbbbbbbb-0000-0000-0000-0000000000f1' returning 1
)
select rls_test.check_eq((select count(*) from changed), 0, 'A cannot delete B shared paper');

-- Role / reputation are server-owned.
do $$
begin
  update public.profiles set role = 'admin' where id = 'aaaaaaaa-0000-0000-0000-00000000000a';
  raise exception 'FAIL: A made themself admin';
exception when insufficient_privilege then
  raise notice 'ok: A cannot change own role';
end;
$$;

-- Reference tables: readable, not writable by non-admins.
select rls_test.check_eq((select count(*) from public.syllabus_units
  where subject_id = '00000000-0000-0000-0000-000000000004'), 5, 'A can read the 5 BCS501 units');
do $$
begin
  insert into public.universities (name, short_name) values ('Fake', 'FAKE');
  raise exception 'FAIL: non-admin wrote a reference table';
exception when insufficient_privilege then
  raise notice 'ok: non-admin cannot write reference tables';
end;
$$;

-- Announcements: A posts to own college; cannot set state directly.
insert into public.announcements (id, college_id, title)
values ('aaaaaaaa-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-000000000002', 'IA-2 on Monday');

do $$
begin
  update public.announcements set state = 'official'
  where id = 'aaaaaaaa-0000-0000-0000-0000000000e1';
  raise exception 'FAIL: A changed announcement state directly';
exception when insufficient_privilege then
  raise notice 'ok: announcement state cannot be updated directly';
end;
$$;

do $$
begin
  perform public.mark_announcement_official('aaaaaaaa-0000-0000-0000-0000000000e1');
  raise exception 'FAIL: student marked announcement official';
exception when insufficient_privilege then
  raise notice 'ok: student cannot mark announcement official';
end;
$$;

-- ---------------------------------------------------------------------------
-- As user B: own data, and confirms A's announcement
-- ---------------------------------------------------------------------------
select rls_test.login('bbbbbbbb-0000-0000-0000-00000000000b');

select rls_test.check_eq((select count(*) from public.papers
  where uploader_id = 'bbbbbbbb-0000-0000-0000-00000000000b'), 2, 'B sees both own papers');
select rls_test.check_eq((select count(*) from public.exams
  where user_id = 'aaaaaaaa-0000-0000-0000-00000000000a'), 0, 'B cannot read A exam');
select rls_test.check_eq((select count(*) from public.announcements), 1, 'B sees same-college announcement');

insert into public.confirmations (announcement_id) values ('aaaaaaaa-0000-0000-0000-0000000000e1');
select rls_test.check_eq((select count(*) from public.confirmations), 1, 'B can confirm A announcement');

-- ---------------------------------------------------------------------------
-- As user C (other university / college)
-- ---------------------------------------------------------------------------
select rls_test.login('cccccccc-0000-0000-0000-00000000000c');

select rls_test.check_eq((select count(*) from public.papers
  where id = 'bbbbbbbb-0000-0000-0000-0000000000f1'), 0, 'C cannot read B shared paper (other university)');
select rls_test.check_eq((select count(*) from public.papers), 1, 'C sees only own private paper');
select rls_test.check_eq((select count(*) from public.announcements), 0, 'C cannot read other college announcements');

-- ---------------------------------------------------------------------------
-- Announcement state functions
-- ---------------------------------------------------------------------------
reset role;
update public.profiles set role = 'rep' where id = 'bbbbbbbb-0000-0000-0000-00000000000b';

select rls_test.login('bbbbbbbb-0000-0000-0000-00000000000b');
select rls_test.check_eq(
  (select count(*) from public.mark_announcement_official('aaaaaaaa-0000-0000-0000-0000000000e1')
   where state = 'official'), 1, 'class rep can mark announcement official');

-- Feedback: students can send it but not read anyone's (not even their own).
select rls_test.login('aaaaaaaa-0000-0000-0000-00000000000a');
insert into public.feedback (page, message) values ('/plan', 'Great app');
select rls_test.check_eq((select count(*) from public.feedback), 0, 'students cannot read feedback');
do $$
begin
  insert into public.feedback (user_id, message)
  values ('bbbbbbbb-0000-0000-0000-00000000000b', 'pretending to be B');
  raise exception 'FAIL: A sent feedback as B';
exception when insufficient_privilege then
  raise notice 'ok: feedback cannot be sent in someone else''s name';
end;
$$;

reset role;
\echo 'All RLS isolation checks passed.'
rollback;
