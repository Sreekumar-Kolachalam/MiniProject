-- Step 4.1: per-student rate limits (decision 0013).

create table public.rate_events (
  id          bigint generated always as identity primary key,
  user_id     uuid not null,
  action      text not null,
  created_at  timestamptz not null default now()
);
create index rate_events_lookup_idx on public.rate_events (user_id, action, created_at desc);
alter table public.rate_events enable row level security;  -- no policies: service role only
revoke all on public.rate_events from anon, authenticated;

-- Record one use of an action; false (and nothing recorded) when the limit is reached.
create function public.hit_rate_limit(p_user uuid, p_action text, p_limit integer, p_window interval)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- one lock per user+action so parallel requests can't both slip under the limit
  perform pg_advisory_xact_lock(hashtextextended(p_user::text || ':' || p_action, 0));
  if (select count(*) from public.rate_events
      where user_id = p_user and action = p_action and created_at > now() - p_window) >= p_limit then
    return false;
  end if;
  insert into public.rate_events (user_id, action) values (p_user, p_action);
  delete from public.rate_events where created_at < now() - interval '7 days'
    and id in (select id from public.rate_events where created_at < now() - interval '7 days' limit 100);
  return true;
end;
$$;
revoke all on function public.hit_rate_limit(uuid, text, integer, interval) from public, anon, authenticated;
grant execute on function public.hit_rate_limit(uuid, text, integer, interval) to service_role;

-- Trigger version for inserts students make directly: TG_ARGV = (action, limit, window).
create function private.rate_limit_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    return new;  -- service role / server jobs are not limited here
  end if;
  if not public.hit_rate_limit(auth.uid(), tg_argv[0], tg_argv[1]::integer, tg_argv[2]::interval) then
    raise exception 'Too many % today. Please try again later.', tg_argv[0]
      using errcode = 'PT429';  -- PostgREST answers HTTP 429
  end if;
  return new;
end;
$$;

create trigger rate_limit before insert on public.announcements
  for each row execute function private.rate_limit_insert('announcements', '10', '1 day');
create trigger rate_limit before insert on public.flags
  for each row execute function private.rate_limit_insert('reports', '30', '1 day');
create trigger rate_limit before insert on public.confirmations
  for each row execute function private.rate_limit_insert('confirmations', '60', '1 day');
create trigger rate_limit before insert on public.feedback
  for each row execute function private.rate_limit_insert('feedback messages', '10', '1 day');
create trigger rate_limit before insert on public.example_answers
  for each row execute function private.rate_limit_insert('example answers', '30', '1 day');
