-- Change requests #16-#18: teacher accounts need an admin's approval, "By teacher" comes only
-- from the server, students choose whether their teachers see their progress, grades are private.
--   psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -f supabase/tests/teachers.sql
\set ON_ERROR_STOP 1
\set QUIET 1
\pset tuples_only on
\pset format unaligned
begin;

create schema tc_t;
create function tc_t.check_eq(actual anyelement, expected anyelement, what text) returns void
language plpgsql as $$
begin
  if actual is distinct from expected then
    raise exception 'FAIL: % (expected %, got %)', what, expected, actual;
  end if;
  raise notice 'ok: %', what;
end;
$$;
create function tc_t.login(p_user uuid) returns void language sql as $$
  select set_config('role', 'authenticated', true),
         set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
$$;
create function tc_t.blocked(stmt text) returns boolean language plpgsql as $$
begin
  execute stmt;
  return false;
exception when insufficient_privilege or check_violation or raise_exception then
  return true;
end;
$$;
grant usage on schema tc_t to anon, authenticated, service_role;
grant execute on all functions in schema tc_t to anon, authenticated, service_role;

-- A: student. B: student who shares progress. T: asks to be a teacher. Z: admin.
-- O: a teacher at another college.
insert into public.colleges (id, university_id, name, code) values
  ('c0000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-000000000001', 'Other College', 'OC');
insert into auth.users (id, email) values
  ('aaaaaaaa-0000-0000-0000-00000000000a', 'a@t'), ('bbbbbbbb-0000-0000-0000-00000000000b', 'b@t'),
  ('77777777-0000-0000-0000-000000000077', 't@t'), ('ffffffff-0000-0000-0000-00000000000f', 'z@t'),
  ('00000000-0000-0000-0000-0000000000ee', 'o@t');
update public.profiles set college_id = '00000000-0000-0000-0000-000000000002';
update public.profiles set college_id = 'c0000000-0000-0000-0000-0000000000c2', role = 'faculty'
  where id = '00000000-0000-0000-0000-0000000000ee';
update public.profiles set role = 'admin' where id = 'ffffffff-0000-0000-0000-00000000000f';

select tc_t.check_eq((select name from public.colleges where id = '00000000-0000-0000-0000-000000000002'),
  'Rao Bahadur Y Mahabaleswarappa Engineering College', 'the college is RYMEC');
select tc_t.check_eq((select credits from public.subjects where code = 'BCS501'), 4::smallint, 'BCS501 has 4 credits');

-- ---- #17 Teacher requests ----------------------------------------------------------------
select tc_t.login('77777777-0000-0000-0000-000000000077');
select tc_t.check_eq(tc_t.blocked('update public.profiles set role = ''faculty'' where id = auth.uid()'), true,
  'a student cannot make themself a teacher');
select tc_t.check_eq(tc_t.blocked('insert into public.teacher_requests (user_id, status) values (auth.uid(), ''approved'')'), true,
  'a request cannot arrive already approved');
insert into public.teacher_requests (user_id) values ('77777777-0000-0000-0000-000000000077');
select tc_t.check_eq((select status || '/' || (college_id = '00000000-0000-0000-0000-000000000002') from public.teacher_requests), 'pending/true',
  'asking to be a teacher makes a pending request for your college');
select tc_t.check_eq(tc_t.blocked('select public.decide_teacher_request(auth.uid(), true)'), true,
  'you cannot approve your own request');
select tc_t.check_eq(tc_t.blocked('select * from public.teacher_request_queue()'), true, 'students cannot see the queue');
select tc_t.check_eq((select role::text from public.profiles where id = auth.uid()), 'student', 'until approved you are a student');

select tc_t.login('aaaaaaaa-0000-0000-0000-00000000000a');
select tc_t.check_eq((select count(*) from public.teacher_requests), 0::bigint, 'A cannot see T''s request');
select tc_t.check_eq(tc_t.blocked('insert into public.teacher_requests (user_id) values (''77777777-0000-0000-0000-000000000077'')'), true,
  'A cannot ask in someone else''s name');

select tc_t.login('ffffffff-0000-0000-0000-00000000000f');
select tc_t.check_eq((select count(*) from public.teacher_request_queue()), 1::bigint, 'the admin sees the open request');
select public.decide_teacher_request('77777777-0000-0000-0000-000000000077', true);
select tc_t.check_eq((select role::text from public.profiles where id = '77777777-0000-0000-0000-000000000077'), 'faculty',
  'approval makes T a teacher');
select tc_t.check_eq((select count(*) from public.teacher_request_queue()), 0::bigint, 'the queue is empty again');

-- ---- #17 "By teacher" ----------------------------------------------------------------------
select tc_t.login('aaaaaaaa-0000-0000-0000-00000000000a');
insert into public.announcements (id, college_id, title, source, by_teacher) values
  ('a1000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000002', 'Student says test on Monday', 'class', true);
select tc_t.check_eq((select by_teacher from public.announcements where id = 'a1000000-0000-0000-0000-0000000000a1'), false,
  'a student cannot label their post "By teacher"');
select tc_t.check_eq(tc_t.blocked('update public.announcements set by_teacher = true where id = ''a1000000-0000-0000-0000-0000000000a1'''),
  true, '... and cannot edit it into one later');

select tc_t.login('77777777-0000-0000-0000-000000000077');
insert into public.announcements (id, college_id, title, source) values
  ('a1000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-000000000002', 'IA-2 on Friday', 'class');
select tc_t.check_eq((select by_teacher || '/' || state from public.announcements where id = 'a1000000-0000-0000-0000-0000000000a2'),
  'true/official', 'a teacher''s post is "By teacher" and confirmed at once');
insert into public.example_answers (id, topic_id, body) values
  ('a2000000-0000-0000-0000-0000000000a1',
   (select st.id from public.syllabus_topics st join public.syllabus_units u on u.id = st.unit_id
    where u.subject_id = '00000000-0000-0000-0000-000000000004' order by st.name limit 1),
   'A model answer written by the teacher, long enough.');
select tc_t.check_eq((select by_teacher from public.example_answers where id = 'a2000000-0000-0000-0000-0000000000a1'), true,
  'a teacher''s example answer is "By teacher"');

reset role;  -- notes and papers arrive through the upload service (service role)
create temp table topic as
  select st.id from public.syllabus_topics st join public.syllabus_units u on u.id = st.unit_id
  where u.subject_id = '00000000-0000-0000-0000-000000000004' order by st.name limit 1;
grant select on topic to authenticated;
insert into public.notes (id, subject_id, topic_id, uploader_id, file_path, file_hash, title, visibility, status, upvotes) values
  ('a3000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000004', (select id from topic),
   'aaaaaaaa-0000-0000-0000-00000000000a', 's.pdf', 'h-s', 'Student notes', 'shared', 'done', 9),
  ('a3000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-000000000004', (select id from topic),
   '77777777-0000-0000-0000-000000000077', 't.pdf', 'h-t', 'Teacher notes', 'shared', 'done', 0);
insert into public.papers (id, subject_id, year, exam_type, file_path, file_hash, uploader_id, status) values
  ('a4000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000004', 2025, 'regular', 'p.pdf', 'h-p',
   '77777777-0000-0000-0000-000000000077', 'done');
select tc_t.check_eq((select by_teacher from public.papers where id = 'a4000000-0000-0000-0000-0000000000a1'), true,
  'a teacher''s paper is "By teacher"');
select tc_t.login('bbbbbbbb-0000-0000-0000-00000000000b');
select tc_t.check_eq((select title || '/' || by_teacher from public.list_topic_notes((select id from topic)) limit 1),
  'Teacher notes/true', 'teacher notes come first, even with fewer votes');

-- ---- #16 Sharing progress --------------------------------------------------------------------
insert into public.task_checkins (subject_id, topic_id, kind, planned_minutes, actual_minutes, understanding)
values ('00000000-0000-0000-0000-000000000004', (select id from topic), 'study', 60, 45, 4);
insert into public.topic_checks (topic_id, score, out_of) values ((select id from topic), 2, 3);
select tc_t.login('aaaaaaaa-0000-0000-0000-00000000000a');
insert into public.task_checkins (subject_id, topic_id, kind, planned_minutes, actual_minutes, understanding)
values ('00000000-0000-0000-0000-000000000004', (select id from topic), 'study', 60, 90, 2);

select tc_t.login('77777777-0000-0000-0000-000000000077');
select tc_t.check_eq((select count(*) from public.task_checkins) + (select count(*) from public.topic_checks), 0::bigint,
  'a teacher sees nothing until a student shares');
select tc_t.login('bbbbbbbb-0000-0000-0000-00000000000b');
update public.profiles set share_progress = true where id = auth.uid();
select tc_t.login('77777777-0000-0000-0000-000000000077');
select tc_t.check_eq((select count(*) from public.task_checkins) || '/' || (select count(*) from public.topic_checks), '1/1',
  'the teacher sees only B''s shared check-in and quick check, not A''s');
select tc_t.check_eq(tc_t.blocked('update public.task_checkins set actual_minutes = 1'), false, 'update runs...');
reset role;
select tc_t.check_eq((select actual_minutes from public.task_checkins where user_id = 'bbbbbbbb-0000-0000-0000-00000000000b'), 45,
  '... but a teacher cannot change a student''s check-in');
select tc_t.login('00000000-0000-0000-0000-0000000000ee');
select tc_t.check_eq((select count(*) from public.task_checkins), 0::bigint, 'a teacher of another college sees nothing');
select tc_t.login('aaaaaaaa-0000-0000-0000-00000000000a');
select tc_t.check_eq((select count(*) from public.task_checkins where user_id <> auth.uid()), 0::bigint,
  'a student never sees a classmate''s progress, shared or not');
select tc_t.check_eq(tc_t.blocked('update public.profiles set share_progress = true where id = ''bbbbbbbb-0000-0000-0000-00000000000b'''), false, 'update runs...');
reset role;
select tc_t.login('bbbbbbbb-0000-0000-0000-00000000000b');
update public.profiles set share_progress = false where id = auth.uid();
select tc_t.login('77777777-0000-0000-0000-000000000077');
select tc_t.check_eq((select count(*) from public.task_checkins), 0::bigint, 'switching sharing off hides it again');

-- ---- #21 Finding a student by USN --------------------------------------------------------------
select tc_t.login('aaaaaaaa-0000-0000-0000-00000000000a');
insert into public.student_usns (usn) values ('1RY22CS001');
select tc_t.login('bbbbbbbb-0000-0000-0000-00000000000b');
insert into public.student_usns (usn) values ('1RY22CS002');
select tc_t.login('77777777-0000-0000-0000-000000000077');
select tc_t.check_eq((select count(*) from public.student_usns), 0::bigint, 'a teacher finds no USN while nobody shares');
select tc_t.login('bbbbbbbb-0000-0000-0000-00000000000b');
update public.profiles set share_progress = true where id = auth.uid();
select tc_t.login('77777777-0000-0000-0000-000000000077');
select tc_t.check_eq((select string_agg(usn, ',') from public.student_usns), '1RY22CS002',
  'the teacher finds B (shares progress), not A (does not)');
select tc_t.check_eq((select count(*) from public.student_usns where usn = '1RY22CS001'), 0::bigint,
  'typing A''s exact USN still finds nothing');
select tc_t.check_eq(tc_t.blocked('update public.student_usns set usn = ''1RY22CS099'''), false, 'update runs...');
reset role;
select tc_t.check_eq((select usn from public.student_usns where user_id = 'bbbbbbbb-0000-0000-0000-00000000000b'), '1RY22CS002',
  '... but a teacher cannot change a student''s USN');
select tc_t.login('00000000-0000-0000-0000-0000000000ee');
select tc_t.check_eq((select count(*) from public.student_usns), 0::bigint, 'a teacher of another college finds nobody');
select tc_t.login('aaaaaaaa-0000-0000-0000-00000000000a');
select tc_t.check_eq((select string_agg(usn, ',') from public.student_usns), '1RY22CS001',
  'a student sees only their own USN, even a classmate''s who shares');
select tc_t.login('bbbbbbbb-0000-0000-0000-00000000000b');
update public.profiles set share_progress = false where id = auth.uid();
select tc_t.login('77777777-0000-0000-0000-000000000077');
select tc_t.check_eq((select count(*) from public.student_usns), 0::bigint, 'switching sharing off hides the USN again');

-- ---- #18 Grades are private --------------------------------------------------------------------
select tc_t.login('aaaaaaaa-0000-0000-0000-00000000000a');
insert into public.grade_entries (semester, subject_id, credits, cie, see, target_grade)
values (5, '00000000-0000-0000-0000-000000000004', 4, 38, 72, 'A');
insert into public.grade_entries (semester, course_code, course_name, credits, cie_only, cie)
values (5, 'BCS586', 'Mini Project', 2, true, 88);
insert into public.past_semesters (semester, sgpa, credits) values (4, 8.4, 22);
select tc_t.check_eq(tc_t.blocked('insert into public.grade_entries (semester, subject_id, credits, cie) values (5, ''00000000-0000-0000-0000-000000000005'', 4, 60)'), true,
  'CIE above 50 is refused for a course with an exam');
select tc_t.login('bbbbbbbb-0000-0000-0000-00000000000b');
select tc_t.check_eq((select count(*) from public.grade_entries) + (select count(*) from public.past_semesters), 0::bigint,
  'B cannot see A''s grades');
select tc_t.check_eq(tc_t.blocked(
  'insert into public.grade_entries (user_id, semester, subject_id, credits) values (''aaaaaaaa-0000-0000-0000-00000000000a'', 5, ''00000000-0000-0000-0000-000000000005'', 4)'),
  true, 'B cannot add grades in A''s name');
select tc_t.login('77777777-0000-0000-0000-000000000077');
select tc_t.check_eq((select count(*) from public.grade_entries), 0::bigint, 'teachers never see grades');
reset role;
set local role anon;
select tc_t.check_eq(tc_t.blocked('select count(*) from public.grade_entries'), true, 'logged-out visitors get nothing');
reset role;

delete from auth.users where id = 'aaaaaaaa-0000-0000-0000-00000000000a';
select tc_t.check_eq((select count(*) from public.grade_entries) + (select count(*) from public.past_semesters), 0::bigint,
  'deleting an account deletes its grades');

rollback;
