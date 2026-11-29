-- Step 4.2: optional AI layer (decision 0014). Everything defaults to OFF.

-- A student's own AI choices.
create table public.ai_prefs (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  ai_features boolean not null default false,
  never_send_content boolean not null default false,
  updated_at timestamptz not null default now()
);
alter table public.ai_prefs enable row level security;
create policy ai_prefs_own_read on public.ai_prefs for select to authenticated using (user_id = auth.uid());
create policy ai_prefs_own_insert on public.ai_prefs for insert to authenticated with check (user_id = auth.uid());
create policy ai_prefs_own_update on public.ai_prefs for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
revoke all on public.ai_prefs from anon;
grant select, insert, update (user_id, ai_features, never_send_content, updated_at) on public.ai_prefs to authenticated;

-- Global switches (the AI kill switch is key 'ai'). Everyone logged in can read; admins change.
create table public.app_flags (
  key text primary key,
  enabled boolean not null,
  updated_at timestamptz not null default now()
);
alter table public.app_flags enable row level security;
create policy app_flags_read on public.app_flags for select to authenticated using (true);
create policy app_flags_admin_update on public.app_flags for update to authenticated
  using (private.is_admin()) with check (private.is_admin());
revoke all on public.app_flags from anon;
grant select on public.app_flags to authenticated;
grant update (enabled, updated_at) on public.app_flags to authenticated;
insert into public.app_flags (key, enabled) values ('ai', true);  -- the server provider is still off by default

-- Cached model answers, by a hash of provider + model + prompt. Service role only.
create table public.llm_cache (
  input_hash text primary key,
  provider text not null,
  model text not null,
  output text not null,
  created_at timestamptz not null default now()
);
alter table public.llm_cache enable row level security;
revoke all on public.llm_cache from anon, authenticated;
