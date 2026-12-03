-- Change request #22: a student can plan with a notes PDF only if they can read it, page text is
-- readable only with the note, and choices and page fixes are private to each student.
--   psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -f supabase/tests/plan_notes.sql
\set ON_ERROR_STOP 1
\set QUIET 1
\pset tuples_only on
\pset format unaligned
begin;

create schema pn_t;
create function pn_t.check_eq(actual anyelement, expected anyelement, what text) returns void
language plpgsql as $$
begin
  if actual is distinct from expected then
    raise exception 'FAIL: % (expected %, got %)', what, expected, actual;
  end if;
  raise notice 'ok: %', what;
end;
$$;
create function pn_t.login(p_user uuid) returns void language sql as $$
  select set_config('role', 'authenticated', true),
         set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
$$;
create function pn_t.blocked(stmt text) returns boolean language plpgsql as $$
begin
  execute stmt;
  return false;
exception when insufficient_privilege or check_violation or raise_exception or foreign_key_violation then
  return true;
end;
$$;
grant usage on schema pn_t to anon, authenticated, service_role;
grant execute on all functions in schema pn_t to anon, authenticated, service_role;

-- A and B: students at the same college. Notes (BCS501): S shared by B, P private to B,
-- I an image (not a PDF), Q failed processing, R not processed yet.
insert into auth.users (id, email) values
  ('aaaaaaaa-0000-0000-0000-00000000000a', 'a@t'), ('bbbbbbbb-0000-0000-0000-00000000000b', 'b@t');
update public.profiles set college_id = '00000000-0000-0000-0000-000000000002';

insert into public.notes (id, subject_id, uploader_id, file_path, title, visibility, status) values
  ('5e000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000004',
   'bbbbbbbb-0000-0000-0000-00000000000b', 's.pdf', 'Shared notes', 'shared', 'done'),
  ('5e000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000004',
   'bbbbbbbb-0000-0000-0000-00000000000b', 'p.pdf', 'Private notes', 'private', 'done'),
  ('5e000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000004',
   'bbbbbbbb-0000-0000-0000-00000000000b', 'i.png', 'A photo', 'shared', 'done'),
  ('5e000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-000000000004',
   'bbbbbbbb-0000-0000-0000-00000000000b', 'q.pdf', 'Unreadable', 'shared', 'failed'),
  ('5e000000-0000-0000-0000-000000000005', '00000000-0000-0000-0000-000000000004',
   'bbbbbbbb-0000-0000-0000-00000000000b', 'r.pdf', 'Not processed yet', 'shared', 'queued');
insert into public.note_pages (note_id, page_no, text) values
  ('5e000000-0000-0000-0000-000000000001', 1, 'Introduction to software engineering and its layers.'),
  ('5e000000-0000-0000-0000-000000000001', 2, 'The spiral model is risk driven; each loop of the spiral has four quadrants.'),
  ('5e000000-0000-0000-0000-000000000001', 3, 'COCOMO estimates effort in person months from KLOC.'),
  ('5e000000-0000-0000-0000-000000000002', 1, 'Private page about the spiral model.');
insert into public.papers (id, subject_id, year, exam_type, file_path, file_hash, status) values
  ('9a000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000004', 2024, 'regular', 'x.pdf', 'pn-hash', 'done');
insert into public.questions (id, paper_id, q_no, text, marks) values
  ('9b000000-0000-0000-0000-000000000001', '9a000000-0000-0000-0000-000000000001', '1a',
   'Explain the spiral model with a neat diagram.', 10),
  ('9b000000-0000-0000-0000-000000000002', '9a000000-0000-0000-0000-000000000001', '1b',
   'Explain the waterfall model.', 10);

-- ---- Choosing a PDF ---------------------------------------------------------------------
select pn_t.login('aaaaaaaa-0000-0000-0000-00000000000a');
select pn_t.check_eq(pn_t.blocked('insert into public.plan_notes (subject_id, note_id) values (''00000000-0000-0000-0000-000000000004'', ''5e000000-0000-0000-0000-000000000002'')'), true,
  'A cannot plan with B''s private note');
select pn_t.check_eq(pn_t.blocked('insert into public.plan_notes (subject_id, note_id) values (''00000000-0000-0000-0000-000000000004'', ''5e000000-0000-0000-0000-000000000003'')'), true,
  'only PDFs can be planned with');
select pn_t.check_eq(pn_t.blocked('insert into public.plan_notes (subject_id, note_id) values (''00000000-0000-0000-0000-000000000004'', ''5e000000-0000-0000-0000-000000000004'')'), true,
  'a note that failed processing cannot be chosen');
select pn_t.check_eq(pn_t.blocked('insert into public.plan_notes (subject_id, note_id) values (''00000000-0000-0000-0000-000000000005'', ''5e000000-0000-0000-0000-000000000001'')'), true,
  'a BCS501 note cannot be used for another subject');
select pn_t.check_eq(pn_t.blocked('insert into public.plan_notes (user_id, subject_id, note_id) values (''bbbbbbbb-0000-0000-0000-00000000000b'', ''00000000-0000-0000-0000-000000000004'', ''5e000000-0000-0000-0000-000000000001'')'), true,
  'A cannot choose for B');
select pn_t.check_eq(pn_t.blocked('insert into public.plan_notes (subject_id, note_id) values (''00000000-0000-0000-0000-000000000004'', ''5e000000-0000-0000-0000-000000000005'')'), false,
  'a shared PDF not processed yet can be chosen (the AI service reads it)');
delete from public.plan_notes;
insert into public.plan_notes (subject_id, note_id)
  values ('00000000-0000-0000-0000-000000000004', '5e000000-0000-0000-0000-000000000001');
select pn_t.check_eq((select count(*) from public.plan_notes), 1::bigint, 'A chose B''s shared PDF');
select pn_t.check_eq(pn_t.blocked('update public.notes set pages_status = ''done'''), true,
  'students cannot set a note''s page status');
select pn_t.check_eq(pn_t.blocked('insert into public.note_pages (note_id, page_no, text) values (''5e000000-0000-0000-0000-000000000001'', 9, ''fake'')'), true,
  'students cannot write page text');

reset role;
select pn_t.check_eq((select pages_status from public.notes where id = '5e000000-0000-0000-0000-000000000001'), 'queued',
  'choosing an unindexed note queues it');
select pn_t.check_eq((select count(*) from public.jobs where type = 'index_note_pages' and target_id = '5e000000-0000-0000-0000-000000000001'), 1::bigint,
  'one index_note_pages job');

-- ---- Pages and answers ------------------------------------------------------------------
select pn_t.login('aaaaaaaa-0000-0000-0000-00000000000a');
select pn_t.check_eq((select count(*) from public.note_pages), 3::bigint, 'A reads the shared note''s pages, not the private one''s');
select pn_t.check_eq(
  (select string_agg(page_no::text, ',') from public.note_pages_for_questions(
     '5e000000-0000-0000-0000-000000000001', array['9b000000-0000-0000-0000-000000000001']::uuid[])),
  '2', 'the spiral model question points to page 2');
select pn_t.check_eq(
  (select count(*) from public.note_pages_for_questions(
     '5e000000-0000-0000-0000-000000000001', array['9b000000-0000-0000-0000-000000000002']::uuid[])),
  0::bigint, 'waterfall is not in these notes ("explain" and "model" alone are not enough)');
select pn_t.check_eq(
  (select count(*) from public.note_pages_for_questions(
     '5e000000-0000-0000-0000-000000000002', array['9b000000-0000-0000-0000-000000000001']::uuid[])),
  0::bigint, 'nothing comes back from a private note A cannot read');

-- ---- Page fixes ---------------------------------------------------------------------------
insert into public.plan_note_fixes (note_id, topic_id, pages)
  values ('5e000000-0000-0000-0000-000000000001',
          (select t.id from public.syllabus_topics t join public.syllabus_units u on u.id = t.unit_id
           where u.subject_id = '00000000-0000-0000-0000-000000000004' order by t.name limit 1),
          '{2,3}');
select pn_t.check_eq(pn_t.blocked('insert into public.plan_note_fixes (note_id, topic_id, pages) select ''5e000000-0000-0000-0000-000000000001'', id, ''{0}'' from public.syllabus_topics limit 1'), true,
  'page 0 is not a page');
select pn_t.check_eq(pn_t.blocked('insert into public.plan_note_fixes (note_id, topic_id, pages) select ''5e000000-0000-0000-0000-000000000002'', id, ''{1}'' from public.syllabus_topics limit 1'), true,
  'no fixes on a note A cannot read');

select pn_t.login('bbbbbbbb-0000-0000-0000-00000000000b');
select pn_t.check_eq((select count(*) from public.plan_notes) + (select count(*) from public.plan_note_fixes), 0::bigint,
  'B cannot see A''s choice or fixes');
select pn_t.check_eq(pn_t.blocked('delete from public.plan_notes'), false, 'deleting runs');
reset role;
select pn_t.check_eq((select count(*) from public.plan_notes), 1::bigint, 'and B''s delete did not touch A''s choice');

select set_config('role', 'anon', true);
select pn_t.check_eq(pn_t.blocked('select * from public.note_pages'), true, 'anon cannot read pages');
reset role;

delete from auth.users where id = 'aaaaaaaa-0000-0000-0000-00000000000a';
select pn_t.check_eq((select count(*) from public.plan_notes) + (select count(*) from public.plan_note_fixes), 0::bigint,
  'deleting an account deletes its choices and fixes');

rollback;
