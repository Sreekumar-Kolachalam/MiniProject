-- Notification rules tests (Step 3.3). Plain SQL; rolls back.
--   psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -f supabase/tests/notifications.sql
\set ON_ERROR_STOP 1
\set QUIET 1
\pset tuples_only on
\pset format unaligned
begin;

create schema nf;
create function nf.check_eq(actual anyelement, expected anyelement, what text) returns void
language plpgsql as $$
begin
  if actual is distinct from expected then
    raise exception 'FAIL: % (expected %, got %)', what, expected, actual;
  end if;
  raise notice 'ok: %', what;
end;
$$;
create function nf.login(p_user uuid) returns void language sql as $$
  select set_config('role', 'authenticated', true),
         set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
$$;
grant usage on schema nf to authenticated;
grant execute on all functions in schema nf to authenticated;

insert into auth.users (id, email) values
  ('aaaaaaaa-0000-0000-0000-00000000000a', 'a@t'), ('bbbbbbbb-0000-0000-0000-00000000000b', 'b@t');

-- Linking Telegram with a one-time code.
select nf.login('aaaaaaaa-0000-0000-0000-00000000000a');
create temp table code as select public.create_telegram_link_code() as c;
grant select on code to authenticated;
select nf.check_eq((select length(c) from code), 6, 'a 6-character link code is issued');
insert into public.notification_prefs (user_id, email_enabled) values ('aaaaaaaa-0000-0000-0000-00000000000a', false)
  on conflict do nothing;
update public.notification_prefs set plan_reminders = false;
select nf.check_eq((select plan_reminders from public.notification_prefs), false, 'students can change their own toggles');
insert into public.notification_prefs (user_id, plan_reminders, quiet_hours_start)
values ('aaaaaaaa-0000-0000-0000-00000000000a', true, '22:00')
on conflict (user_id) do update set plan_reminders = excluded.plan_reminders, quiet_hours_start = excluded.quiet_hours_start;
select nf.check_eq((select plan_reminders from public.notification_prefs), true, 'saving settings with insert-or-update works');
do $$
begin
  update public.notification_prefs set user_id = 'bbbbbbbb-0000-0000-0000-00000000000b';
  raise exception 'FAIL: moved settings to another user';
exception when insufficient_privilege then
  raise notice 'ok: settings cannot be moved to another user';
end;
$$;
do $$
begin
  update public.notification_prefs set telegram_chat_id = 999;
  raise exception 'FAIL: student set a chat id';
exception when insufficient_privilege then
  raise notice 'ok: students cannot set a Telegram chat id themselves';
end;
$$;
do $$
begin
  perform public.link_telegram((select c from code), 999);
  raise exception 'FAIL: student called link_telegram';
exception when insufficient_privilege then
  raise notice 'ok: only the bot (service role) can link a chat';
end;
$$;
do $$
begin
  insert into public.notifications (user_id, type) values ('aaaaaaaa-0000-0000-0000-00000000000a', 'fake');
  raise exception 'FAIL: student created a notification';
exception when insufficient_privilege then
  raise notice 'ok: students cannot create notifications';
end;
$$;
reset role;

select nf.check_eq(public.link_telegram(lower((select c from code)), 4242),
  'aaaaaaaa-0000-0000-0000-00000000000a'::uuid, 'the code links the chat (case-insensitive)');
select nf.check_eq((select telegram_chat_id from public.notification_prefs where user_id = 'aaaaaaaa-0000-0000-0000-00000000000a'),
  4242::bigint, 'chat id saved');
select nf.check_eq(public.link_telegram((select c from code), 1), null::uuid, 'a code works only once');
update public.notification_prefs set telegram_link_code = 'OLD123', telegram_link_expires = now() - interval '1 minute'
  where user_id = 'aaaaaaaa-0000-0000-0000-00000000000a';
select nf.check_eq(public.link_telegram('OLD123', 1), null::uuid, 'an expired code does not link');

-- Idempotency + queue.
insert into public.notifications (user_id, type, idempotency_key, send_at) values
  ('aaaaaaaa-0000-0000-0000-00000000000a', 'daily_plan', 'daily:a:2026-12-01', now() - interval '1 minute'),
  ('aaaaaaaa-0000-0000-0000-00000000000a', 'deadline', 'deadline:x:a:3d', now() + interval '1 day');
insert into public.notifications (user_id, type, idempotency_key)
  values ('aaaaaaaa-0000-0000-0000-00000000000a', 'daily_plan', 'daily:a:2026-12-01')
  on conflict (idempotency_key) do nothing;
select nf.check_eq((select count(*) from public.notifications where idempotency_key = 'daily:a:2026-12-01'), 1::bigint,
  'the same notification is never created twice');
create temp table claimed as select * from public.claim_notifications(10);
select nf.check_eq((select count(*) from claimed), 1::bigint, 'only due notifications are claimed');
select nf.check_eq((select status from claimed), 'sending', 'claimed notifications are marked sending');
select nf.check_eq((select count(*) from public.claim_notifications(10)), 0::bigint, 'a claimed notification is not handed out again');

select nf.login('bbbbbbbb-0000-0000-0000-00000000000b');
select nf.check_eq((select count(*) from public.notifications), 0::bigint, 'B cannot see A''s notifications');
select nf.check_eq((select count(*) from public.notification_prefs), 0::bigint, 'B cannot see A''s settings');

reset role;
\echo 'All notification checks passed.'
rollback;
