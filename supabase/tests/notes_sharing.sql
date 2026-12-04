-- Notes sharing tests (Step 3.1). Plain SQL; rolls back.
--   psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -f supabase/tests/notes_sharing.sql
\set ON_ERROR_STOP 1
\set QUIET 1
\pset tuples_only on
\pset format unaligned
begin;

create schema nt;
create function nt.check_eq(actual anyelement, expected anyelement, what text) returns void
language plpgsql as $$
begin
  if actual is distinct from expected then
    raise exception 'FAIL: % (expected %, got %)', what, expected, actual;
  end if;
  raise notice 'ok: %', what;
end;
$$;
create function nt.login(p_user uuid) returns void language sql as $$
  select set_config('role', 'authenticated', true),
         set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
$$;
create function nt.rep(p_user uuid) returns integer language sql security definer as $$
  select reputation from public.profiles where id = p_user;
$$;
grant usage on schema nt to authenticated;
grant execute on all functions in schema nt to authenticated;

insert into auth.users (id, email) values
  ('aaaaaaaa-0000-0000-0000-00000000000a', 'a@test.local'),
  ('bbbbbbbb-0000-0000-0000-00000000000b', 'b@test.local'),
  ('cccccccc-0000-0000-0000-00000000000c', 'c@test.local'),
  ('dddddddd-0000-0000-0000-00000000000d', 'admin@test.local');
insert into public.universities (id, name, short_name) values ('99999999-0000-0000-0000-000000000001', 'Other', 'OTH');
insert into public.colleges (id, university_id, name) values ('99999999-0000-0000-0000-000000000002', '99999999-0000-0000-0000-000000000001', 'Other College');
update public.profiles set college_id = '00000000-0000-0000-0000-000000000002'
  where id in ('aaaaaaaa-0000-0000-0000-00000000000a', 'bbbbbbbb-0000-0000-0000-00000000000b', 'dddddddd-0000-0000-0000-00000000000d');
update public.profiles set college_id = '99999999-0000-0000-0000-000000000002' where id = 'cccccccc-0000-0000-0000-00000000000c';
update public.profiles set role = 'admin' where id = 'dddddddd-0000-0000-0000-00000000000d';

create temp table topic as
  select t.id, t.unit_id from public.syllabus_topics t join public.syllabus_units u on u.id = t.unit_id
  where u.subject_id = '00000000-0000-0000-0000-000000000004' and t.name = 'Empirical Estimation Models';
grant select on topic to authenticated;

-- A registers a shared and a private note (as the AI service would); same file twice = one note.
create temp table reg as
  select 'shared' as kind, * from public.register_note('aaaaaaaa-0000-0000-0000-00000000000a',
    '00000000-0000-0000-0000-000000000004', (select unit_id from topic), (select id from topic),
    'COCOMO summary', '00000000-0000-0000-0000-000000000004/n1.pdf', 'hash-n1', 'shared')
  union all
  select 'private', * from public.register_note('aaaaaaaa-0000-0000-0000-00000000000a',
    '00000000-0000-0000-0000-000000000004', (select unit_id from topic), (select id from topic),
    'My scribbles', '00000000-0000-0000-0000-000000000004/n2.pdf', 'hash-n2', 'private')
  union all
  select 'dup', * from public.register_note('bbbbbbbb-0000-0000-0000-00000000000b',
    '00000000-0000-0000-0000-000000000004', null, (select id from topic),
    'Same file', '00000000-0000-0000-0000-000000000004/n1.pdf', 'hash-n1', 'shared');
grant select on reg to authenticated;
select nt.check_eq((select duplicate from reg where kind = 'dup'), true, 'same file twice is one note');
select nt.check_eq((select count(*) from public.jobs where type = 'ingest_note'), 2::bigint, 'one ingest job per new note');
update public.notes set status = 'done';
insert into storage.objects (bucket_id, name, owner_id) values
  ('notes', '00000000-0000-0000-0000-000000000004/n1.pdf', 'aaaaaaaa-0000-0000-0000-00000000000a'),
  ('notes', '00000000-0000-0000-0000-000000000004/n2.pdf', 'aaaaaaaa-0000-0000-0000-00000000000a');

-- B (same university) sees the shared note only, and can open its file.
select nt.login('bbbbbbbb-0000-0000-0000-00000000000b');
select nt.check_eq((select count(*) from public.list_topic_notes((select id from topic))), 1::bigint, 'B sees only the shared note');
select nt.check_eq((select contributor from public.list_topic_notes((select id from topic))), 'a@test.local', 'contributor is shown');
select nt.check_eq((select count(*) from storage.objects where bucket_id = 'notes'), 1::bigint, 'B can open only the shared note''s file');
do $$
begin
  insert into public.notes (subject_id, file_path, title) values ('00000000-0000-0000-0000-000000000004', 'x', 'sneaky');
  raise exception 'FAIL: student inserted a note directly';
exception when insufficient_privilege then
  raise notice 'ok: notes can only be added through the upload service';
end;
$$;

-- Voting: score and reputation follow.
insert into public.votes (target_type, target_id, value) values ('note', (select note_id from reg where kind = 'shared'), 1);
select nt.check_eq((select score from public.list_topic_notes((select id from topic))), 1, 'upvote raises the score');
select nt.check_eq(nt.rep('aaaaaaaa-0000-0000-0000-00000000000a'), 2, 'uploader gets +2 reputation per upvote');
update public.votes set value = -1 where user_id = 'bbbbbbbb-0000-0000-0000-00000000000b';
select nt.check_eq((select score from public.list_topic_notes((select id from topic))), -1, 'flipping to a downvote');
select nt.check_eq(nt.rep('aaaaaaaa-0000-0000-0000-00000000000a'), 0, 'flipping takes the +2 back');
do $$
begin
  insert into public.votes (target_type, target_id, value) values ('note', (select note_id from reg where kind = 'shared'), 1);
  raise exception 'FAIL: voted twice';
exception when unique_violation then
  raise notice 'ok: one vote per student per note';
end;
$$;

-- A cannot vote on their own note.
select nt.login('aaaaaaaa-0000-0000-0000-00000000000a');
do $$
begin
  insert into public.votes (target_type, target_id, value) values ('note', (select note_id from reg where kind = 'shared'), 1);
  raise exception 'FAIL: voted on own note';
exception when insufficient_privilege then
  raise notice 'ok: no voting on your own note';
end;
$$;
select nt.check_eq((select count(*) from public.list_topic_notes((select id from topic))), 2::bigint, 'A sees both own notes');

-- C (another university) sees nothing.
select nt.login('cccccccc-0000-0000-0000-00000000000c');
select nt.check_eq((select count(*) from public.list_topic_notes((select id from topic))), 0::bigint, 'C (other university) sees no notes');
select nt.check_eq((select count(*) from storage.objects where bucket_id = 'notes'), 0::bigint, 'C cannot open note files');

-- B reports the note; only an admin can resolve it.
select nt.login('bbbbbbbb-0000-0000-0000-00000000000b');
insert into public.flags (target_type, target_id, reason) values ('note', (select note_id from reg where kind = 'shared'), 'Textbook scan');
do $$
begin
  perform public.resolve_flag((select id from public.flags limit 1), true);
  raise exception 'FAIL: student resolved a report';
exception when insufficient_privilege then
  raise notice 'ok: only admins resolve reports';
end;
$$;
reset role;
create temp table flag_id as select id from public.flags;
grant select on flag_id to authenticated;
select nt.login('dddddddd-0000-0000-0000-00000000000d');
select nt.check_eq((select count(*) from public.flags), 1::bigint, 'admin sees open reports');
select public.resolve_flag((select id from flag_id), true);
select nt.check_eq(nt.rep('aaaaaaaa-0000-0000-0000-00000000000a'), -1, 'valid report costs the uploader 1 point');
select nt.login('bbbbbbbb-0000-0000-0000-00000000000b');
select nt.check_eq((select count(*) from public.list_topic_notes((select id from topic))), 0::bigint, 'a valid report takes the note down');

reset role;
-- Notes for a whole module or the whole subject (no topic) are listed under every topic they
-- cover, after the topic's own notes; a different module's notes are not.
create temp table wide as
  select 'module' as kind, * from public.register_note('aaaaaaaa-0000-0000-0000-00000000000a',
    '00000000-0000-0000-0000-000000000004', (select unit_id from topic), null,
    'Whole module notes', '00000000-0000-0000-0000-000000000004/w1.pdf', 'hash-w1', 'shared')
  union all
  select 'subject', * from public.register_note('aaaaaaaa-0000-0000-0000-00000000000a',
    '00000000-0000-0000-0000-000000000004', null, null,
    'Whole subject notes', '00000000-0000-0000-0000-000000000004/w2.pdf', 'hash-w2', 'shared')
  union all
  select 'other module', * from public.register_note('aaaaaaaa-0000-0000-0000-00000000000a',
    '00000000-0000-0000-0000-000000000004',
    (select u.id from public.syllabus_units u
     where u.subject_id = '00000000-0000-0000-0000-000000000004' and u.id <> (select unit_id from topic)
     order by u.unit_no limit 1), null,
    'Another module', '00000000-0000-0000-0000-000000000004/w3.pdf', 'hash-w3', 'shared');
update public.notes set status = 'done' where id in (select note_id from wide);
grant select on wide to authenticated;
select nt.login('bbbbbbbb-0000-0000-0000-00000000000b');
select nt.check_eq((select string_agg(title || ':' || covers, ', ') from public.list_topic_notes((select id from topic))),
  'Whole module notes:module, Whole subject notes:subject', 'a topic lists its module''s and subject''s notes, not another module''s');
select nt.login('cccccccc-0000-0000-0000-00000000000c');
select nt.check_eq((select count(*) from public.list_topic_notes((select id from topic))), 0::bigint,
  'C (other university) still sees no notes');
reset role;
-- A whole module's notes: its whole-module notes, every topic note in it (with the topic name)
-- and whole-subject notes; never another module's, and the same privacy rules.
select nt.login('aaaaaaaa-0000-0000-0000-00000000000a');
select nt.check_eq((select string_agg(title || ':' || covers, ', ') from public.list_module_notes((select unit_id from topic)) where covers <> 'topic'),
  'Whole module notes:module, Whole subject notes:subject', 'module list: module notes first, subject notes last, not another module''s');
select nt.check_eq((select count(*) from public.list_module_notes((select unit_id from topic))
                    where covers = 'topic' and topic_name = 'Empirical Estimation Models'), 2::bigint,
  'module list includes the module''s topic notes, named by topic (A sees both own notes)');
select nt.login('bbbbbbbb-0000-0000-0000-00000000000b');
select nt.check_eq((select count(*) from public.list_module_notes((select unit_id from topic)) where covers = 'topic'), 0::bigint,
  'B does not see A''s private or taken-down topic notes in the module list');
select nt.login('cccccccc-0000-0000-0000-00000000000c');
select nt.check_eq((select count(*) from public.list_module_notes((select unit_id from topic))), 0::bigint,
  'C (other university) sees nothing in the module list');
reset role;
-- A whole-module PDF opens at the chosen topic's first page (from the page index); a student's
-- own page fix wins for them only; topic notes have no page.
insert into public.note_pages (note_id, page_no, topic_id, text) values
  ((select note_id from wide where kind = 'module'), 1, null, 'intro'),
  ((select note_id from wide where kind = 'module'), 3, (select id from topic), 'cocomo'),
  ((select note_id from wide where kind = 'module'), 4, (select id from topic), 'cocomo ii');
select nt.login('bbbbbbbb-0000-0000-0000-00000000000b');
select nt.check_eq((select topic_page from public.list_topic_notes((select id from topic)) where covers = 'module'), 3,
  'a module PDF opens at the topic''s first page');
select nt.check_eq((select topic_page from public.list_topic_notes((select id from topic)) where covers = 'subject'), null::integer,
  'a PDF with no pages for the topic opens at the start');
select nt.login('aaaaaaaa-0000-0000-0000-00000000000a');
insert into public.plan_note_fixes (note_id, topic_id, pages)
  values ((select note_id from wide where kind = 'module'), (select id from topic), '{7,8}');
select nt.check_eq((select topic_page from public.list_topic_notes((select id from topic)) where covers = 'module'), 7,
  'the student''s own page fix wins');
select nt.check_eq((select count(*) from public.list_topic_notes((select id from topic)) where covers = 'topic' and topic_page is not null), 0::bigint,
  'a note for just this topic opens at the start');
select nt.login('bbbbbbbb-0000-0000-0000-00000000000b');
select nt.check_eq((select topic_page from public.list_topic_notes((select id from topic)) where covers = 'module'), 3,
  'another student''s page fix does not change mine');
reset role;
-- #19 Subject pack: every readable note of the subject with its module; same privacy rules.
select public.register_note('aaaaaaaa-0000-0000-0000-00000000000a',
  '00000000-0000-0000-0000-000000000004', (select unit_id from topic), null,
  'Still being read', '00000000-0000-0000-0000-000000000004/w4.pdf', 'hash-w4', 'shared');
select nt.login('bbbbbbbb-0000-0000-0000-00000000000b');
select nt.check_eq((select string_agg(title, ', ' order by title) from public.list_subject_notes('00000000-0000-0000-0000-000000000004')),
  'Another module, Whole module notes, Whole subject notes',
  'the pack lists every shared, read note of the subject; not A''s private, taken-down or unread ones');
select nt.check_eq((select unit_no from public.list_subject_notes('00000000-0000-0000-0000-000000000004') where title = 'Whole module notes'),
  (select u.unit_no from public.syllabus_units u where u.id = (select unit_id from topic)),
  'a whole-module note carries its module number');
select nt.check_eq((select covers || ':' || coalesce(unit_no::text, 'none') from public.list_subject_notes('00000000-0000-0000-0000-000000000004') offset 2 limit 1),
  'subject:none', 'whole-subject notes come last, with no module');
select nt.login('aaaaaaaa-0000-0000-0000-00000000000a');
select nt.check_eq((select count(*) from public.list_subject_notes('00000000-0000-0000-0000-000000000004') where title = 'My scribbles'), 1::bigint,
  'the uploader sees their own private note in the pack');
select nt.check_eq((select count(*) from public.list_subject_notes('00000000-0000-0000-0000-000000000004') where title = 'Still being read'), 0::bigint,
  'a note still being read is not in the pack');
select nt.login('cccccccc-0000-0000-0000-00000000000c');
select nt.check_eq((select count(*) from public.list_subject_notes('00000000-0000-0000-0000-000000000004')), 0::bigint,
  'C (other university) sees nothing in the pack');
reset role;
\echo 'All notes sharing checks passed.'
rollback;
