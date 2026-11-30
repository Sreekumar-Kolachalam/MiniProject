-- Security pass (Step 4.1): RLS everywhere, two-user isolation on EVERY private table,
-- and rate limits. Plain SQL; rolls back.
--   psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -f supabase/tests/security.sql
\set ON_ERROR_STOP 1
\set QUIET 1
\pset tuples_only on
\pset format unaligned
begin;

create schema sec;
create function sec.check_eq(actual anyelement, expected anyelement, what text) returns void
language plpgsql as $$
begin
  if actual is distinct from expected then
    raise exception 'FAIL: % (expected %, got %)', what, expected, actual;
  end if;
  raise notice 'ok: %', what;
end;
$$;
create function sec.login(p_user uuid) returns void language sql as $$
  select set_config('role', 'authenticated', true),
         set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
$$;
grant usage on schema sec to authenticated;
grant execute on all functions in schema sec to authenticated;

-- ---------------------------------------------------------------------------
-- 1. Every table in public has RLS on; anon can read nothing.
-- ---------------------------------------------------------------------------
select sec.check_eq(
  (select string_agg(c.relname, ', ') from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity),
  null, 'every public table has row-level security on');
select sec.check_eq(
  (select string_agg(table_name, ', ') from information_schema.role_table_grants
   where grantee = 'anon' and table_schema = 'public' and privilege_type = 'SELECT'
     and table_name in ('exams', 'topic_confidence', 'study_plans', 'plan_tasks', 'notifications',
                        'notification_prefs', 'votes', 'flags', 'feedback', 'paper_uploads', 'profiles',
                        'ai_prefs', 'app_flags', 'llm_cache', 'rate_events', 'student_subjects', 'llm_settings')),
  null, 'logged-out visitors have no access to private tables');

-- ---------------------------------------------------------------------------
-- 2. A and B each own one row in every private table.
-- ---------------------------------------------------------------------------
insert into auth.users (id, email) values
  ('aaaaaaaa-0000-0000-0000-00000000000a', 'a@t'), ('bbbbbbbb-0000-0000-0000-00000000000b', 'b@t');
update public.profiles set college_id = '00000000-0000-0000-0000-000000000002';
create temp table ids as select
  (select id from public.syllabus_topics limit 1) as topic,
  '00000000-0000-0000-0000-000000000004'::uuid as subject;
grant select on ids to authenticated;

insert into public.papers (id, subject_id, year, exam_type, file_path, file_hash, uploader_id, visibility, status)
values ('5ec00000-0000-0000-0000-0000000000a1', (select subject from ids), 2025, 'regular', 'x.pdf', 'sec-h', 'aaaaaaaa-0000-0000-0000-00000000000a', 'shared', 'done');
insert into public.announcements (id, college_id, title, author_id)
values ('5ec00000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-000000000002', 'Test', 'aaaaaaaa-0000-0000-0000-00000000000a');

do $$
declare
  u uuid;
begin
  foreach u in array array['aaaaaaaa-0000-0000-0000-00000000000a', 'bbbbbbbb-0000-0000-0000-00000000000b']::uuid[] loop
    insert into public.exams (user_id, subject_id, exam_date) values (u, (select subject from ids), '2027-01-10');
    insert into public.topic_confidence (user_id, topic_id, score) values (u, (select topic from ids), 3);
    insert into public.study_plans (id, user_id, subject_id) values (md5(u::text)::uuid, u, (select subject from ids));
    insert into public.plan_tasks (plan_id, date, minutes, kind) values (md5(u::text)::uuid, '2027-01-02', 30, 'study');
    insert into public.notifications (user_id, type, idempotency_key) values (u, 'test', 'sec:' || u);
    insert into public.notification_prefs (user_id) values (u);
    insert into public.votes (user_id, target_type, target_id, value) values (u, 'paper', '5ec00000-0000-0000-0000-0000000000a1', 1);
    insert into public.flags (user_id, target_type, target_id, reason) values (u, 'paper', '5ec00000-0000-0000-0000-0000000000a1', 'x');
    insert into public.feedback (user_id, message) values (u, 'hello');
    insert into public.paper_uploads (paper_id, user_id) values ('5ec00000-0000-0000-0000-0000000000a1', u) on conflict do nothing;
    insert into public.ai_prefs (user_id, ai_features) values (u, true);
    insert into public.student_subjects (user_id, subject_id) values (u, (select subject from ids));
  end loop;
end;
$$;

-- As A: B's rows in every private table are invisible, and can't be changed or deleted.
select sec.login('aaaaaaaa-0000-0000-0000-00000000000a');
create temp table result (tbl text, seen bigint, updated bigint, deleted bigint);
grant all on result to authenticated;
do $$
declare
  t text;
  b uuid := 'bbbbbbbb-0000-0000-0000-00000000000b';
  seen bigint; changed bigint; removed bigint;
begin
  foreach t in array array['exams', 'topic_confidence', 'study_plans', 'notifications',
                           'notification_prefs', 'votes', 'flags', 'feedback', 'paper_uploads', 'ai_prefs'] loop
    execute format('select count(*) from public.%I where user_id = $1', t) into seen using b;
    begin
      execute format('with c as (update public.%I set updated_at = now() where user_id = $1 returning 1) select count(*) from c', t)
        into changed using b;
    exception when insufficient_privilege then changed := 0;
    end;
    begin
      execute format('with c as (delete from public.%I where user_id = $1 returning 1) select count(*) from c', t)
        into removed using b;
    exception when insufficient_privilege then removed := 0;
    end;
    insert into result values (t, seen, changed, removed);
  end loop;
  -- plan_tasks belong to B through B's plan
  select count(*) into seen from public.plan_tasks where plan_id = md5(b::text)::uuid;
  with c as (update public.plan_tasks set done = true where plan_id = md5(b::text)::uuid returning 1) select count(*) into changed from c;
  with c as (delete from public.plan_tasks where plan_id = md5(b::text)::uuid returning 1) select count(*) into removed from c;
  insert into result values ('plan_tasks', seen, changed, removed);
  -- student_subjects has no update at all; check read and delete.
  select count(*) into seen from public.student_subjects where user_id = b;
  with c as (delete from public.student_subjects where user_id = b returning 1) select count(*) into removed from c;
  insert into result values ('student_subjects', seen, 0, removed);
end;
$$;
select sec.check_eq((select string_agg(tbl, ', ' order by tbl) from result where seen + updated + deleted > 0), null,
  'A cannot read, change or delete B''s rows in any private table');
select sec.check_eq((select count(*) from result), 12::bigint, 'all 12 private tables were checked');

-- Inserting rows in B's name fails everywhere.
create temp table insert_result (tbl text, blocked boolean);
grant all on insert_result to authenticated;
do $$
declare
  b uuid := 'bbbbbbbb-0000-0000-0000-00000000000b';
  stmt text;
  stmts text[] := array[
    'insert into public.exams (user_id, subject_id, exam_date) values (%L, ''00000000-0000-0000-0000-000000000004'', ''2027-02-01'')',
    'insert into public.topic_confidence (user_id, topic_id, score) values (%L, (select id from public.syllabus_topics offset 1 limit 1), 2)',
    'insert into public.study_plans (user_id, subject_id) values (%L, ''00000000-0000-0000-0000-000000000004'')',
    'insert into public.votes (user_id, target_type, target_id, value) values (%L, ''note'', gen_random_uuid(), 1)',
    'insert into public.flags (user_id, target_type, target_id, reason) values (%L, ''note'', gen_random_uuid(), ''x'')',
    'insert into public.feedback (user_id, message) values (%L, ''as B'')',
    'insert into public.notification_prefs (user_id) values (%L)',
    'insert into public.ai_prefs (user_id) values (%L)',
    'insert into public.student_subjects (user_id, subject_id) values (%L, ''00000000-0000-0000-0000-000000000005'')',
    'insert into public.confirmations (user_id, announcement_id) values (%L, ''5ec00000-0000-0000-0000-0000000000a2'')'
  ];
begin
  foreach stmt in array stmts loop
    begin
      execute format(stmt, b);
      insert into insert_result values (split_part(stmt, ' ', 3), false);
    exception when insufficient_privilege or unique_violation then
      insert into insert_result values (split_part(stmt, ' ', 3), true);
    end;
  end loop;
end;
$$;
select sec.check_eq((select string_agg(tbl, ', ') from insert_result where not blocked), null,
  'A cannot create rows in B''s name in any private table');
reset role;

-- ---------------------------------------------------------------------------
-- 3. Rate limits
-- ---------------------------------------------------------------------------
select sec.login('bbbbbbbb-0000-0000-0000-00000000000b');
do $$
begin
  perform public.hit_rate_limit('bbbbbbbb-0000-0000-0000-00000000000b', 'x', 1, interval '1 day');
  raise exception 'FAIL: student called hit_rate_limit';
exception when insufficient_privilege then
  raise notice 'ok: students cannot touch the rate-limit counters';
end;
$$;
do $$
declare
  i integer;
begin
  for i in 1..10 loop
    insert into public.announcements (college_id, title, author_id)
    values ('00000000-0000-0000-0000-000000000002', 'Post ' || i, 'bbbbbbbb-0000-0000-0000-00000000000b');
  end loop;
  insert into public.announcements (college_id, title, author_id)
  values ('00000000-0000-0000-0000-000000000002', 'Post 11', 'bbbbbbbb-0000-0000-0000-00000000000b');
  raise exception 'FAIL: 11th announcement in a day was accepted';
exception when sqlstate 'PT429' then
  raise notice 'ok: the 11th announcement in a day is refused with 429';
end;
$$;
reset role;
select sec.check_eq(public.hit_rate_limit('aaaaaaaa-0000-0000-0000-00000000000a', 'search', 2, interval '1 hour'), true, 'first use is allowed');
select sec.check_eq(public.hit_rate_limit('aaaaaaaa-0000-0000-0000-00000000000a', 'search', 2, interval '1 hour'), true, 'second use is allowed');
select sec.check_eq(public.hit_rate_limit('aaaaaaaa-0000-0000-0000-00000000000a', 'search', 2, interval '1 hour'), false, 'third use within the hour is refused');
select sec.check_eq(public.hit_rate_limit('bbbbbbbb-0000-0000-0000-00000000000b', 'search', 2, interval '1 hour'), true, 'limits are per student');


-- ---------------------------------------------------------------------------
-- 4. AI layer (Step 4.2): kill switch only admins change; cache invisible to students.
-- ---------------------------------------------------------------------------
select sec.login('bbbbbbbb-0000-0000-0000-00000000000b');
select sec.check_eq((select enabled from public.app_flags where key = 'ai'), true, 'students can read the AI switch');
create temp table flag_change as select 0::bigint as n;
grant all on flag_change to authenticated;
with c as (update public.app_flags set enabled = false where key = 'ai' returning 1)
update flag_change set n = (select count(*) from c);
select sec.check_eq((select n from flag_change), 0::bigint, 'a student cannot flip the AI kill switch');
do $$
begin
  perform count(*) from public.llm_cache;
  raise exception 'FAIL: student read llm_cache';
exception when insufficient_privilege then
  raise notice 'ok: students cannot read the AI answer cache';
end;
$$;
reset role;
update public.profiles set role = 'admin' where id = 'aaaaaaaa-0000-0000-0000-00000000000a';
select sec.login('aaaaaaaa-0000-0000-0000-00000000000a');
update public.app_flags set enabled = false where key = 'ai';
reset role;
select sec.check_eq((select enabled from public.app_flags where key = 'ai'), false, 'an admin can flip the AI kill switch');

\echo 'All security checks passed.'
rollback;
