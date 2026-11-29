-- Step 3.3: notifications (email + Telegram), idempotent sending, Telegram linking.

-- ---------------------------------------------------------------------------
-- Preferences: Telegram link (chat id is never writable by students)
-- ---------------------------------------------------------------------------
alter table public.notification_prefs
  add column telegram_enabled      boolean not null default true,
  add column telegram_chat_id      bigint,
  add column telegram_link_code    text unique,
  add column telegram_link_expires timestamptz;

drop policy "notification_prefs: owner only" on public.notification_prefs;
create policy "notification_prefs: read own" on public.notification_prefs
  for select to authenticated using (user_id = (select auth.uid()));
create policy "notification_prefs: insert own" on public.notification_prefs
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "notification_prefs: update own" on public.notification_prefs
  for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke insert, update, delete on public.notification_prefs from authenticated;
grant insert (user_id, email_enabled, push_enabled, deadline_reminders, plan_reminders,
              quiet_hours_start, quiet_hours_end, telegram_enabled)
  on public.notification_prefs to authenticated;
-- user_id is included so "insert or update" (upsert) works; RLS still pins it to the caller.
grant update (user_id, email_enabled, push_enabled, deadline_reminders, plan_reminders,
              quiet_hours_start, quiet_hours_end, telegram_enabled)
  on public.notification_prefs to authenticated;

-- A fresh one-time code for linking Telegram (valid 15 minutes).
create function public.create_telegram_link_code()
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_code text := upper(substr(md5(gen_random_uuid()::text), 1, 6));
begin
  if auth.uid() is null then
    raise exception 'log in first' using errcode = '42501';
  end if;
  insert into public.notification_prefs (user_id, telegram_link_code, telegram_link_expires)
  values (auth.uid(), v_code, now() + interval '15 minutes')
  on conflict (user_id) do update
    set telegram_link_code = excluded.telegram_link_code,
        telegram_link_expires = excluded.telegram_link_expires;
  return v_code;
end;
$$;
revoke all on function public.create_telegram_link_code() from public, anon;
grant execute on function public.create_telegram_link_code() to authenticated;

-- Called by the bot webhook (service role): code -> chat id. Returns the user id or null.
create function public.link_telegram(p_code text, p_chat_id bigint)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid;
begin
  update public.notification_prefs
  set telegram_chat_id = p_chat_id, telegram_enabled = true,
      telegram_link_code = null, telegram_link_expires = null
  where telegram_link_code = upper(btrim(p_code)) and telegram_link_expires > now()
  returning user_id into v_user;
  return v_user;
end;
$$;
revoke all on function public.link_telegram(text, bigint) from public, anon, authenticated;
grant execute on function public.link_telegram(text, bigint) to service_role;

-- ---------------------------------------------------------------------------
-- Notifications: idempotent, queued, read-only for students
-- ---------------------------------------------------------------------------
alter table public.notifications
  add column idempotency_key text unique,
  add column status   text not null default 'pending'
    check (status in ('pending', 'sending', 'sent', 'skipped', 'failed')),
  add column channels text[] not null default '{}',
  add column error    text,
  add column attempts integer not null default 0;
drop index public.notifications_due_idx;
create index notifications_due_idx on public.notifications (send_at) where status = 'pending';

drop policy "notifications: owner only" on public.notifications;
create policy "notifications: read own" on public.notifications
  for select to authenticated using (user_id = (select auth.uid()));
revoke insert, update, delete on public.notifications from authenticated;

-- Take up to p_limit due notifications; two senders never get the same one.
create function public.claim_notifications(p_limit integer default 50)
returns setof public.notifications
language sql
security definer
set search_path = ''
as $$
  update public.notifications n
  set status = 'sending', attempts = n.attempts + 1
  where n.id in (
    select q.id from public.notifications q
    where q.status = 'pending' and q.send_at <= now()
    order by q.send_at
    for update skip locked
    limit greatest(p_limit, 1)
  )
  returning n.*;
$$;
revoke all on function public.claim_notifications(integer) from public, anon, authenticated;
grant execute on function public.claim_notifications(integer) to service_role;
