-- Change request #20: a student's USN and the SGPA typed at sign-up are theirs alone.
--   psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -f supabase/tests/student_details.sql
\set ON_ERROR_STOP 1
\set QUIET 1
\pset tuples_only on
\pset format unaligned
begin;

create schema sd_t;
create function sd_t.check_eq(actual anyelement, expected anyelement, what text) returns void
language plpgsql as $$
begin
  if actual is distinct from expected then
    raise exception 'FAIL: % (expected %, got %)', what, expected, actual;
  end if;
  raise notice 'ok: %', what;
end;
$$;
create function sd_t.login(p_user uuid) returns void language sql as $$
  select set_config('role', 'authenticated', true),
         set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
$$;
create function sd_t.blocked(stmt text) returns boolean language plpgsql as $$
begin
  execute stmt;
  return false;
exception when insufficient_privilege or check_violation or raise_exception then
  return true;
end;
$$;
grant usage on schema sd_t to anon, authenticated, service_role;
grant execute on all functions in schema sd_t to anon, authenticated, service_role;

-- A and B: students at the same college (so they can read each other's profiles).
insert into auth.users (id, email) values
  ('aaaaaaaa-0000-0000-0000-00000000000a', 'a@t'), ('bbbbbbbb-0000-0000-0000-00000000000b', 'b@t');
update public.profiles set college_id = '00000000-0000-0000-0000-000000000002', semester = 5
  where id in ('aaaaaaaa-0000-0000-0000-00000000000a', 'bbbbbbbb-0000-0000-0000-00000000000b');

select sd_t.login('aaaaaaaa-0000-0000-0000-00000000000a');
insert into public.student_usns (usn) values ('1RY22CS045');
select sd_t.check_eq((select usn from public.student_usns), '1RY22CS045', 'A saves and reads their own USN');
update public.student_usns set usn = '1RY22CS046';
select sd_t.check_eq((select usn from public.student_usns), '1RY22CS046', 'A can change their USN');
select sd_t.check_eq(sd_t.blocked($$update public.student_usns set usn = '1ry22cs046'$$), true,
  'a USN must be in the VTU format, in capitals');
select sd_t.check_eq(sd_t.blocked($$insert into public.student_usns (user_id, usn) values ('bbbbbbbb-0000-0000-0000-00000000000b', '1RY22CS001')$$), true,
  'A cannot save a USN for B');
-- The SGPA from sign-up: no credits yet.
insert into public.past_semesters (semester, sgpa) values (4, 7.85);
select sd_t.check_eq((select sgpa::text || '/' || coalesce(credits::text, 'none') from public.past_semesters), '7.85/none',
  'last semester''s SGPA can be saved without credits');

select sd_t.login('bbbbbbbb-0000-0000-0000-00000000000b');
select sd_t.check_eq((select count(*) from public.profiles where id = 'aaaaaaaa-0000-0000-0000-00000000000a'), 1::bigint,
  'B can see A''s profile (same college)');
select sd_t.check_eq((select count(*) from public.student_usns), 0::bigint, 'but B cannot see A''s USN');
select sd_t.check_eq((select count(*) from public.past_semesters), 0::bigint, 'nor A''s SGPA');
update public.student_usns set usn = '1RY22CS999';
delete from public.student_usns;
reset role;
select sd_t.check_eq((select usn from public.student_usns where user_id = 'aaaaaaaa-0000-0000-0000-00000000000a'), '1RY22CS046',
  'B cannot change or delete A''s USN');

set role anon;
select sd_t.check_eq(sd_t.blocked($$select * from public.student_usns$$), true, 'logged-out visitors cannot read USNs');
reset role;

select sd_t.login('aaaaaaaa-0000-0000-0000-00000000000a');
delete from public.student_usns;
select sd_t.check_eq((select count(*) from public.student_usns), 0::bigint, 'A can remove their USN');
reset role;

\echo 'All student details checks passed.'
rollback;
