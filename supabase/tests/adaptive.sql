-- Change requests #13-#15: check-ins, quick checks and tutor chats are private to each student;
-- topic difficulty shares only an aggregate from 3+ students; students can pick the built-in AI.
--   psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -f supabase/tests/adaptive.sql
\set ON_ERROR_STOP 1
\set QUIET 1
\pset tuples_only on
\pset format unaligned
begin;

create schema ad_t;
create function ad_t.check_eq(actual anyelement, expected anyelement, what text) returns void
language plpgsql as $$
begin
  if actual is distinct from expected then
    raise exception 'FAIL: % (expected %, got %)', what, expected, actual;
  end if;
  raise notice 'ok: %', what;
end;
$$;
create function ad_t.login(p_user uuid) returns void language sql as $$
  select set_config('role', 'authenticated', true),
         set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
$$;
create function ad_t.blocked(stmt text) returns boolean language plpgsql as $$
begin
  execute stmt;
  return false;
exception when insufficient_privilege or check_violation then
  return true;
end;
$$;
grant usage on schema ad_t to anon, authenticated, service_role;
grant execute on all functions in schema ad_t to anon, authenticated, service_role;

-- Students A, B, C, D (C and D only add check-ins for the difficulty aggregate).
insert into auth.users (id, email) values
  ('aaaaaaaa-0000-0000-0000-00000000000a', 'a@t'), ('bbbbbbbb-0000-0000-0000-00000000000b', 'b@t'),
  ('cccccccc-0000-0000-0000-00000000000c', 'c@t'), ('dddddddd-0000-0000-0000-00000000000d', 'd@t');
update public.profiles set college_id = '00000000-0000-0000-0000-000000000002';

-- Each has a BCS501 plan with one study task on the first topic.
create temp table t as
  select (select st.id from public.syllabus_topics st join public.syllabus_units u on u.id = st.unit_id
          where u.subject_id = '00000000-0000-0000-0000-000000000004' order by u.unit_no, st.name limit 1) as topic,
         '00000000-0000-0000-0000-000000000004'::uuid as subject;
grant select on t to authenticated;
insert into public.study_plans (id, user_id, subject_id)
select md5(u::text)::uuid, u, '00000000-0000-0000-0000-000000000004'
from unnest(array['aaaaaaaa-0000-0000-0000-00000000000a', 'bbbbbbbb-0000-0000-0000-00000000000b',
                  'cccccccc-0000-0000-0000-00000000000c', 'dddddddd-0000-0000-0000-00000000000d']::uuid[]) u;
insert into public.plan_tasks (id, plan_id, date, topic_id, minutes, kind)
select md5('task' || p.user_id::text)::uuid, p.id, current_date, (select topic from t), 60, 'study'
from public.study_plans p;

-- ---- B checks in, takes a quick check and chats with the tutor ------------------------------
select ad_t.login('bbbbbbbb-0000-0000-0000-00000000000b');
insert into public.task_checkins (task_id, subject_id, topic_id, kind, planned_minutes, actual_minutes, understanding)
values (md5('taskbbbbbbbb-0000-0000-0000-00000000000b')::uuid, (select subject from t), (select topic from t), 'study', 60, 120, 2);
insert into public.topic_checks (topic_id, score, out_of) values ((select topic from t), 1, 3);
insert into public.tutor_chats (id, subject_id, title) values ('7c000000-0000-0000-0000-00000000000b', (select subject from t), 'B''s chat');
insert into public.tutor_messages (chat_id, role, content) values ('7c000000-0000-0000-0000-00000000000b', 'student', 'secret question');
select ad_t.check_eq((select count(*) from public.task_checkins), 1::bigint, 'B sees their own check-in');
select ad_t.check_eq(ad_t.blocked(format(
  'insert into public.task_checkins (task_id, subject_id, kind, planned_minutes, actual_minutes) values (%L, %L, ''study'', 60, 60)',
  md5('taskaaaaaaaa-0000-0000-0000-00000000000a')::uuid, (select subject from t))), true,
  'B cannot check in on A''s task');

-- ---- A sees none of it and can change none of it ------------------------------------------
select ad_t.login('aaaaaaaa-0000-0000-0000-00000000000a');
select ad_t.check_eq((select count(*) from public.task_checkins) + (select count(*) from public.topic_checks)
  + (select count(*) from public.tutor_chats) + (select count(*) from public.tutor_messages), 0::bigint,
  'A cannot read B''s check-ins, quick checks, chats or messages');
with c as (update public.task_checkins set actual_minutes = 1 returning 1) select ad_t.check_eq((select count(*) from c), 0::bigint, 'A cannot change B''s check-in');
with c as (update public.tutor_chats set title = 'x' returning 1) select ad_t.check_eq((select count(*) from c), 0::bigint, 'A cannot rename B''s chat');
with c as (delete from public.tutor_messages returning 1) select ad_t.check_eq((select count(*) from c), 0::bigint, 'A cannot delete B''s messages');
with c as (delete from public.topic_checks returning 1) select ad_t.check_eq((select count(*) from c), 0::bigint, 'A cannot delete B''s quick checks');
select ad_t.check_eq(ad_t.blocked(format(
  'insert into public.topic_checks (user_id, topic_id, score, out_of) values (%L, %L, 3, 3)',
  'bbbbbbbb-0000-0000-0000-00000000000b', (select topic from t))), true, 'A cannot add a quick check in B''s name');
select ad_t.check_eq(ad_t.blocked(
  'insert into public.tutor_messages (chat_id, role, content) values (''7c000000-0000-0000-0000-00000000000b'', ''tutor'', ''injected'')'),
  true, 'A cannot write into B''s chat');
select ad_t.check_eq(ad_t.blocked(format(
  'insert into public.tutor_chats (user_id, subject_id, title) values (%L, %L, ''as B'')',
  'bbbbbbbb-0000-0000-0000-00000000000b', (select subject from t))), true, 'A cannot create a chat in B''s name');
select ad_t.check_eq(ad_t.blocked(format(
  'insert into public.topic_checks (topic_id, score, out_of) values (%L, 5, 3)', (select topic from t))), true,
  'a quick check cannot score more than its total');

-- ---- Topic difficulty: only an aggregate, only from 3+ students ----------------------------
select ad_t.check_eq((select count(*) from public.topic_difficulty((select subject from t))), 0::bigint,
  'one student''s times are never shown as a topic difficulty');
reset role;
insert into public.task_checkins (user_id, task_id, subject_id, topic_id, kind, planned_minutes, actual_minutes)
select u, md5('task' || u::text)::uuid, (select subject from t), (select topic from t), 'study', 60, m
from (values ('cccccccc-0000-0000-0000-00000000000c'::uuid, 90), ('dddddddd-0000-0000-0000-00000000000d'::uuid, 60)) v(u, m);
select ad_t.login('aaaaaaaa-0000-0000-0000-00000000000a');
select ad_t.check_eq((select round(ratio::numeric, 2) || '/' || students from public.topic_difficulty((select subject from t))),
  '1.50/3', 'with 3 students A sees only the median ratio (120, 90, 60 of 60 min -> 1.5) and the count');

-- ---- #15: A can choose the built-in AI without a key, but not "own key" without one --------
insert into public.llm_settings (user_id, mode) values ('aaaaaaaa-0000-0000-0000-00000000000a', 'builtin');
select ad_t.check_eq((select mode from public.llm_settings), 'builtin', 'a student can choose StudyPilot''s built-in AI');
update public.llm_settings set mode = 'standard';
select ad_t.check_eq((select mode from public.llm_settings), 'standard', '... and switch back to standard');
select ad_t.check_eq(ad_t.blocked('update public.llm_settings set mode = ''own_key'''), true,
  'own key cannot be chosen without a key saved by the AI service');
select ad_t.check_eq(ad_t.blocked('insert into public.llm_settings (user_id, mode) values (''bbbbbbbb-0000-0000-0000-00000000000b'', ''builtin'')'),
  true, 'a student cannot create settings for someone else');

-- ---- Logged-out visitors get nothing; deleting an account removes its rows -----------------
reset role;
set local role anon;
select ad_t.check_eq(ad_t.blocked('select count(*) from public.tutor_messages'), true, 'logged-out visitors cannot read chats');
reset role;
delete from auth.users where id = 'bbbbbbbb-0000-0000-0000-00000000000b';
select ad_t.check_eq((select count(*) from public.tutor_messages where chat_id = '7c000000-0000-0000-0000-00000000000b')
  + (select count(*) from public.topic_checks where user_id = 'bbbbbbbb-0000-0000-0000-00000000000b')
  + (select count(*) from public.task_checkins where user_id = 'bbbbbbbb-0000-0000-0000-00000000000b'), 0::bigint,
  'deleting B''s account deletes their check-ins, quick checks and chats');

rollback;
