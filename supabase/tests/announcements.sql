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

-- a = author, b/c/d/g/h/i = classmates, e = class rep, f = admin (all same college)
insert into auth.users (id, email) values
  ('aaaaaaaa-0000-0000-0000-00000000000a', 'a@t'), ('bbbbbbbb-0000-0000-0000-00000000000b', 'b@t'),
  ('cccccccc-0000-0000-0000-00000000000c', 'c@t'), ('dddddddd-0000-0000-0000-00000000000d', 'd@t'),
  ('eeeeeeee-0000-0000-0000-00000000000e', 'rep@t'), ('ffffffff-0000-0000-0000-00000000000f', 'admin@t'),
  ('99999999-0000-0000-0000-000000000001', 'g@t'), ('99999999-0000-0000-0000-000000000002', 'h@t'),
  ('99999999-0000-0000-0000-000000000003', 'i@t');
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

-- Change request #8: up/down votes. 5 upvotes -> confirmed (was 3 confirmations).
select an.login('bbbbbbbb-0000-0000-0000-00000000000b');
insert into public.confirmations (announcement_id) values ('a1000000-0000-0000-0000-000000000001');
select an.check_eq((select value from public.confirmations where user_id = 'bbbbbbbb-0000-0000-0000-00000000000b'), 1::smallint, 'a vote is an upvote unless said otherwise');
select an.login('cccccccc-0000-0000-0000-00000000000c');
insert into public.confirmations (announcement_id, value) values ('a1000000-0000-0000-0000-000000000001', 1);
select an.login('dddddddd-0000-0000-0000-00000000000d');
insert into public.confirmations (announcement_id, value) values ('a1000000-0000-0000-0000-000000000001', 1);
select an.check_eq(an.state('a1000000-0000-0000-0000-000000000001'), 'unverified', 'three upvotes are not enough any more');
do $$
begin
  insert into public.confirmations (announcement_id) values ('a1000000-0000-0000-0000-000000000001');
  raise exception 'FAIL: voted twice';
exception when unique_violation then
  raise notice 'ok: one vote per student';
end;
$$;
select an.login('99999999-0000-0000-0000-000000000001');
insert into public.confirmations (announcement_id, value) values ('a1000000-0000-0000-0000-000000000001', 1);
select an.check_eq(an.state('a1000000-0000-0000-0000-000000000001'), 'unverified', 'four upvotes are not enough');
select an.login('99999999-0000-0000-0000-000000000002');
insert into public.confirmations (announcement_id, value) values ('a1000000-0000-0000-0000-000000000001', 1);
select an.check_eq(an.state('a1000000-0000-0000-0000-000000000001'), 'confirmed', '5 distinct upvotes make it confirmed');

-- Changing a vote recounts: one upvote turned down -> back to unverified.
update public.confirmations set value = -1 where announcement_id = 'a1000000-0000-0000-0000-000000000001';
select an.check_eq(an.state('a1000000-0000-0000-0000-000000000001'), 'unverified', 'switching an upvote to a downvote drops it below 5');
select an.check_eq((select count(*) from public.confirmations where announcement_id = 'a1000000-0000-0000-0000-000000000001' and value = -1), 1::bigint, 'a student changed only their own vote');
delete from public.confirmations where announcement_id = 'a1000000-0000-0000-0000-000000000001';
select an.check_eq((select count(*) from public.confirmations where announcement_id = 'a1000000-0000-0000-0000-000000000001'), 4::bigint, 'a student can take their vote back');
do $$
begin
  insert into public.confirmations (announcement_id, value) values ('a1000000-0000-0000-0000-000000000001', 2);
  raise exception 'FAIL: vote of 2 accepted';
exception when check_violation then
  raise notice 'ok: votes are only +1 or -1';
end;
$$;
-- Another student's vote can't be changed or removed.
create temp table touched as select 0::bigint as n;
grant all on touched to authenticated;
with c as (update public.confirmations set value = -1 where user_id = 'bbbbbbbb-0000-0000-0000-00000000000b' returning 1)
update touched set n = (select count(*) from c);
with c as (delete from public.confirmations where user_id = 'bbbbbbbb-0000-0000-0000-00000000000b' returning 1)
update touched set n = n + (select count(*) from c);
select an.check_eq((select n from touched), 0::bigint, 'nobody can change or remove someone else''s vote');
select an.login('99999999-0000-0000-0000-000000000002');
insert into public.confirmations (announcement_id, value) values ('a1000000-0000-0000-0000-000000000001', 1);
select an.check_eq(an.state('a1000000-0000-0000-0000-000000000001'), 'confirmed', 'back to 5 upvotes -> confirmed again');

-- Downvotes: 3+ and more down than up -> disputed (kept off plans).
select an.login('aaaaaaaa-0000-0000-0000-00000000000a');
insert into public.announcements (id, college_id, title, source, kind)
values ('a1000000-0000-0000-0000-000000000009', '00000000-0000-0000-0000-000000000002', 'No college tomorrow', 'group_message', 'cancelled');
select an.check_eq((select kind from public.announcements where id = 'a1000000-0000-0000-0000-000000000009'), 'cancelled', 'posts can be other kinds than deadlines');
do $$
begin
  insert into public.announcements (college_id, title, source, kind)
  values ('00000000-0000-0000-0000-000000000002', 'Weird', 'class', 'party');
  raise exception 'FAIL: unknown kind accepted';
exception when check_violation then
  raise notice 'ok: kind must be deadline / test / cancelled / event / notice';
end;
$$;
select an.login('bbbbbbbb-0000-0000-0000-00000000000b');
insert into public.confirmations (announcement_id, value) values ('a1000000-0000-0000-0000-000000000009', -1);
select an.login('cccccccc-0000-0000-0000-00000000000c');
insert into public.confirmations (announcement_id, value) values ('a1000000-0000-0000-0000-000000000009', -1);
select an.check_eq(an.state('a1000000-0000-0000-0000-000000000009'), 'unverified', 'two downvotes are not enough to dispute');
select an.login('dddddddd-0000-0000-0000-00000000000d');
insert into public.confirmations (announcement_id, value) values ('a1000000-0000-0000-0000-000000000009', -1);
select an.check_eq(an.state('a1000000-0000-0000-0000-000000000009'), 'disputed', '3 downvotes and more down than up -> disputed');
select an.login('99999999-0000-0000-0000-000000000003');
insert into public.confirmations (announcement_id, value) values ('a1000000-0000-0000-0000-000000000009', 1);
select an.check_eq(an.state('a1000000-0000-0000-0000-000000000009'), 'disputed', 'one upvote does not undo a clear dispute');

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
select an.check_eq((select count(*) from public.announcements), 2::bigint, 'banned users can still read'); -- the remaining post + the 'No college tomorrow' notice

reset role;
\echo 'All announcement checks passed.'
rollback;
