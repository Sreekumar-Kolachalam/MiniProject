-- Change request #11: each student may use their own AI key (decision 0016).
-- The key itself lives in Supabase Vault (encrypted at rest). Students can see which provider and
-- model they chose and the last 4 characters of the key, never the key. Only the AI service
-- (service role) can save, read or delete keys, through the functions below.

create table public.llm_settings (
  user_id     uuid primary key default auth.uid() references public.profiles (id) on delete cascade,
  mode        text not null default 'standard' check (mode in ('standard', 'own_key')),
  provider    text check (provider in ('openai', 'gemini', 'groq', 'openrouter', 'deepseek', 'mistral', 'anthropic')),
  model       text check (model is null or char_length(model) between 1 and 100),
  key_hint    text check (key_hint is null or char_length(key_hint) <= 8),
  secret_id   uuid,
  verified_at timestamptz,
  updated_at  timestamptz not null default now(),
  constraint own_key_needs_a_key check (mode = 'standard' or secret_id is not null)
);
alter table public.llm_settings enable row level security;
create policy "llm_settings: read own" on public.llm_settings
  for select to authenticated using (user_id = (select auth.uid()));
create policy "llm_settings: switch own mode" on public.llm_settings
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on public.llm_settings from anon, authenticated;
grant select (user_id, mode, provider, model, key_hint, verified_at, updated_at) on public.llm_settings to authenticated;
grant update (mode, updated_at) on public.llm_settings to authenticated;

-- Save (or replace) a student's key. Service role only.
create function public.save_llm_key(p_user uuid, p_provider text, p_model text, p_key text, p_hint text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  sid uuid;
begin
  select s.secret_id into sid from public.llm_settings s where s.user_id = p_user;
  if sid is null then
    sid := vault.create_secret(p_key, 'llm-key-' || p_user::text, 'StudyPilot: a student''s own AI key');
  else
    perform vault.update_secret(sid, p_key);
  end if;
  insert into public.llm_settings (user_id, mode, provider, model, key_hint, secret_id, verified_at, updated_at)
  values (p_user, 'own_key', p_provider, p_model, p_hint, sid, now(), now())
  on conflict (user_id) do update
    set mode = 'own_key', provider = excluded.provider, model = excluded.model, key_hint = excluded.key_hint,
        secret_id = sid, verified_at = now(), updated_at = now();
end;
$$;

-- The decrypted key for one request. Service role only; returns nothing in standard mode.
create function public.get_llm_key(p_user uuid)
returns table (provider text, model text, api_key text)
language sql
stable
security definer
set search_path = ''
as $$
  select s.provider, s.model, d.decrypted_secret
  from public.llm_settings s
  join vault.decrypted_secrets d on d.id = s.secret_id
  where s.user_id = p_user and s.mode = 'own_key';
$$;

-- Remove a student's key completely and go back to standard. Service role only.
create function public.delete_llm_key(p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  sid uuid;
begin
  select s.secret_id into sid from public.llm_settings s where s.user_id = p_user;
  update public.llm_settings
    set mode = 'standard', provider = null, model = null, key_hint = null, secret_id = null,
        verified_at = null, updated_at = now()
  where user_id = p_user;
  if sid is not null then
    delete from vault.secrets where id = sid;
  end if;
end;
$$;

revoke all on function public.save_llm_key(uuid, text, text, text, text) from public, anon, authenticated;
revoke all on function public.get_llm_key(uuid) from public, anon, authenticated;
revoke all on function public.delete_llm_key(uuid) from public, anon, authenticated;
grant execute on function public.save_llm_key(uuid, text, text, text, text) to service_role;
grant execute on function public.get_llm_key(uuid) to service_role;
grant execute on function public.delete_llm_key(uuid) to service_role;

-- When the settings row goes (account deletion), its Vault secret goes too.
create function private.llm_settings_deleted()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.secret_id is not null then
    delete from vault.secrets where id = old.secret_id;
  end if;
  return old;
end;
$$;
create trigger llm_settings_deleted after delete on public.llm_settings
  for each row execute function private.llm_settings_deleted();

-- ---------------------------------------------------------------------------
-- Change request #12: Ask the college also answers from unconfirmed announcements
-- (marked, ranked after trusted sources). Disputed posts are never used.
-- New column `trust`: null for documents, the post's state for announcements.
-- ---------------------------------------------------------------------------
drop function public.kb_search(uuid, text, extensions.vector, integer);
create function public.kb_search(
  p_college_id uuid,
  p_query text,
  p_query_embedding extensions.vector(384) default null,
  p_limit integer default 8
)
returns table (
  kind text, id uuid, title text, text text, source_url text, last_updated date,
  fts_rank real, similarity real, trust text
)
language sql
stable
security invoker
set search_path = ''
as $$
  with q as (
    select nullif(replace(plainto_tsquery('english', coalesce(p_query, ''))::text, '&', '|'), '')::tsquery as tsq
  ),
  chunks as (
    select 'document'::text as kind, d.id, d.title, c.text, d.source_url, d.last_updated,
           coalesce(ts_rank_cd(c.fts, q.tsq, 1 | 32), 0)::real as fts_rank,
           case when p_query_embedding is null or c.embedding is null then 0
                else 1 - (c.embedding operator(extensions.<=>) p_query_embedding) end::real as similarity,
           null::text as trust
    from public.kb_chunks c
    join public.kb_documents d on d.id = c.document_id
    cross join q
    where d.college_id = p_college_id and d.status = 'indexed'
      and ((q.tsq is not null and c.fts @@ q.tsq) or p_query_embedding is not null)
  ),
  news as (
    select 'announcement'::text, a.id, a.title, concat_ws('. ', a.title, a.body), null::text,
           a.created_at::date,
           ts_rank_cd(to_tsvector('english', concat_ws(' ', a.title, a.body)), q.tsq, 1 | 32)::real,
           0::real,
           a.state::text
    from public.announcements a
    cross join q
    where a.college_id = p_college_id and a.state in ('confirmed', 'official', 'unverified')
      and q.tsq is not null and to_tsvector('english', concat_ws(' ', a.title, a.body)) @@ q.tsq
  )
  select * from (select * from chunks union all select * from news) hits
  order by fts_rank + similarity desc
  limit greatest(1, least(p_limit, 20));
$$;
grant execute on function public.kb_search(uuid, text, extensions.vector, integer) to authenticated, service_role;
