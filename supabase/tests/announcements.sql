-- Announcement trust + moderation tests (Step 3.2). Plain SQL; rolls back.
--   psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -f supabase/tests/announcements.sql
\set ON_ERROR_STOP 1
\set QUIET 1
\pset tuples_only on
\pset format unaligned
begin;

create schema an;
create function an.check_eq(actual anyelement, expected anyelement, what text) returns void
language plpgsql as $$
begin
  if actual is distinct from expected then
    raise exception 'FAIL: % (expected %, got %)', what, expected, actual;
  end if;
  raise notice 'ok: %', what;
end;
$$;
create function an.login(p_user uuid) returns void language sql as $$
  select set_config('role', 'authenticated', true),
         set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
$$;
create function an.state(p_id uuid) returns text language sql security definer as $$
  select state::text from public.announcements where id = p_id;
$$;
create function an.rep(p_user uuid) returns integer language sql security definer as $$
  select reputation from public.profiles where id = p_user;
$$;
grant usage on schema an to authenticated;
grant execute on all functions in schema an to authenticated;

-- a = author, b/c/d = classmates, r = class rep, x = admin (all same college)
insert into auth.users (id, email) values
  ('aaaaaaaa-0000-0000-0000-00000000000a', 'a@t'), ('bbbbbbbb-0000-0000-0000-00000000000b', 'b@t'),
  ('cccccccc-0000-0000-0000-00000000000c', 'c@t'), ('dddddddd-0000-0000-0000-00000000000d', 'd@t'),
  ('eeeeeeee-0000-0000-0000-00000000000e', 'rep@t'), ('ffffffff-0000-0000-0000-00000000000f', 'admin@t');
update public.profiles set college_id = '00000000-0000-0000-0000-000000000002';
update public.profiles set role = 'rep' where id = 'eeeeeeee-0000-0000-0000-00000000000e';
update public.profiles set role = 'admin' where id = 'ffffffff-0000-0000-0000-00000000000f';

-- Student posts: starts unverified.
select an.login('aaaaaaaa-0000-0000-0000-00000000000a');
insert into public.announcements (id, college_id, subject_id, title, deadline, source) values
  ('a1000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000004',
   'IA-2 on 12/12', now() + interval '13 days', 'class'),
  ('a1000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000002', null,
   'Assignment due Friday', now() + interval '5 days', 'group_message');
select an.check_eq(an.state('a1000000-0000-0000-0000-000000000001'), 'unverified', 'a student''s post starts unverified');
do $$
begin
  insert into public.confirmations (announcement_id) values ('a1000000-0000-0000-0000-000000000001');
  raise exception 'FAIL: author confirmed own post';
exception when insufficient_privilege then
  raise notice 'ok: authors cannot confirm their own post';
end;
$$;
do $$
begin
  insert into public.announcements (college_id, title, source) values ('00000000-0000-0000-0000-000000000002', 'x', 'whatsapp');
  raise exception 'FAIL: unknown source accepted';
exception when check_violation then
  raise notice 'ok: source must be class / notice board / group message / other';
end;
$$;

-- Three classmates confirm -> confirmed.
select an.login('bbbbbbbb-0000-0000-0000-00000000000b');
insert into public.confirmations (announcement_id) values ('a1000000-0000-0000-0000-000000000001');
select an.login('cccccccc-0000-0000-0000-00000000000c');
insert into public.confirmations (announcement_id) values ('a1000000-0000-0000-0000-000000000001');
select an.check_eq(an.state('a1000000-0000-0000-0000-000000000001'), 'unverified', 'two confirmations are not enough');
do $$
begin
  insert into public.confirmations (announcement_id) values ('a1000000-0000-0000-0000-000000000001');
  raise exception 'FAIL: confirmed twice';
exception when unique_violation then
  raise notice 'ok: one confirmation per student';
end;
$$;
select an.login('dddddddd-0000-0000-0000-00000000000d');
insert into public.confirmations (announcement_id) values ('a1000000-0000-0000-0000-000000000001');
select an.check_eq(an.state('a1000000-0000-0000-0000-000000000001'), 'confirmed', '3 distinct students make it confirmed');

-- Rep: posts are official at once; can approve a student's post.
select an.login('eeeeeeee-0000-0000-0000-00000000000e');
insert into public.announcements (id, college_id, title, source)
values ('a1000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000002', 'Lab moved to Monday', 'notice_board');
select an.check_eq(an.state('a1000000-0000-0000-0000-000000000003'), 'official', 'a rep''s post is official immediately');
select public.mark_announcement_official('a1000000-0000-0000-0000-000000000002');
select an.check_eq(an.state('a1000000-0000-0000-0000-000000000002'), 'official', 'a rep can make a student''s post official');

-- Reports and moderation.
select an.login('bbbbbbbb-0000-0000-0000-00000000000b');
insert into public.flags (target_type, target_id, reason) values ('announcement', 'a1000000-0000-0000-0000-000000000002', 'Wrong date');
select an.login('cccccccc-0000-0000-0000-00000000000c');
insert into public.flags (target_type, target_id, reason) values ('announcement', 'a1000000-0000-0000-0000-000000000002', 'Spam');
do $$
begin
  perform * from public.moderation_queue();
  raise exception 'FAIL: student read the moderation queue';
exception when insufficient_privilege then
  raise notice 'ok: only admins see the moderation queue';
end;
$$;
select an.login('ffffffff-0000-0000-0000-00000000000f');
create temp table q as select * from public.moderation_queue();
select an.check_eq((select reports from q where target_id = 'a1000000-0000-0000-0000-000000000002'), 2::bigint, 'reports about the same post are grouped');
select an.check_eq((select title from q), 'Assignment due Friday', 'queue shows what was reported');
select public.resolve_flag((select flag_id from q), true);
select an.check_eq((select count(*) from public.announcements where id = 'a1000000-0000-0000-0000-000000000002'), 0::bigint, 'a valid report removes the announcement');
select an.check_eq((select count(*) from public.flags where status = 'open'), 0::bigint, 'all reports about it are resolved together');
select an.check_eq(an.rep('aaaaaaaa-0000-0000-0000-00000000000a'), -1, 'the author loses a reputation point');
delete from public.announcements where id = 'a1000000-0000-0000-0000-000000000003';
select an.check_eq((select count(*) from public.announcements where id = 'a1000000-0000-0000-0000-000000000003'), 0::bigint, 'admins can remove any announcement');

-- Bans.
select an.login('bbbbbbbb-0000-0000-0000-00000000000b');
do $$
begin
  perform public.set_ban('aaaaaaaa-0000-0000-0000-00000000000a', true);
  raise exception 'FAIL: student banned someone';
exception when insufficient_privilege then
  raise notice 'ok: only admins can ban';
end;
$$;
delete from public.announcements where id = 'a1000000-0000-0000-0000-000000000001';
select an.check_eq((select count(*) from public.announcements where id = 'a1000000-0000-0000-0000-000000000001'), 1::bigint, 'students cannot remove others'' posts');
select an.login('ffffffff-0000-0000-0000-00000000000f');
select public.set_ban('aaaaaaaa-0000-0000-0000-00000000000a', true);
select an.login('aaaaaaaa-0000-0000-0000-00000000000a');
do $$
begin
  insert into public.announcements (college_id, title) values ('00000000-0000-0000-0000-000000000002', 'spam again');
  raise exception 'FAIL: banned user posted';
exception when insufficient_privilege then
  raise notice 'ok: banned users cannot post';
end;
$$;
do $$
begin
  insert into public.flags (target_type, target_id, reason) values ('announcement', 'a1000000-0000-0000-0000-000000000001', 'x');
  raise exception 'FAIL: banned user reported';
exception when insufficient_privilege then
  raise notice 'ok: banned users cannot report';
end;
$$;
select an.check_eq((select count(*) from public.announcements), 1::bigint, 'banned users can still read');

reset role;
\echo 'All announcement checks passed.'
rollback;
