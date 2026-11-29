-- Step 5.1: college knowledge base and assistant (decision 0015).
-- Only public college information. Admins keep it up to date; students read their own college's.

create table public.kb_documents (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references public.colleges (id) on delete cascade,
  title text not null check (char_length(title) between 3 and 200),
  source_url text check (source_url is null or source_url ~ '^https?://'),
  file_path text,
  body text not null default '' check (char_length(body) <= 200000),
  last_updated date not null default current_date,
  verified_by uuid references public.profiles (id) on delete set null,
  status text not null default 'queued' check (status in ('queued', 'indexed', 'failed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index kb_documents_college on public.kb_documents (college_id);

create table public.kb_chunks (
  id bigint generated always as identity primary key,
  document_id uuid not null references public.kb_documents (id) on delete cascade,
  chunk_no integer not null,
  text text not null,
  fts tsvector generated always as (to_tsvector('english', text)) stored,
  embedding extensions.vector(384),
  unique (document_id, chunk_no)
);
create index kb_chunks_fts on public.kb_chunks using gin (fts);
create index kb_chunks_embedding on public.kb_chunks using hnsw (embedding extensions.vector_cosine_ops);

alter table public.kb_documents enable row level security;
alter table public.kb_chunks enable row level security;

create policy kb_documents_read on public.kb_documents for select to authenticated
  using (college_id = private.current_college_id() or private.is_admin());
create policy kb_documents_admin_insert on public.kb_documents for insert to authenticated
  with check (private.is_admin());
create policy kb_documents_admin_update on public.kb_documents for update to authenticated
  using (private.is_admin()) with check (private.is_admin());
create policy kb_documents_admin_delete on public.kb_documents for delete to authenticated
  using (private.is_admin());
create policy kb_chunks_read on public.kb_chunks for select to authenticated
  using (exists (select 1 from public.kb_documents d where d.id = document_id));  -- RLS on d applies

revoke all on public.kb_documents, public.kb_chunks from anon;
grant select, delete on public.kb_documents to authenticated;
grant insert (college_id, title, source_url, body, last_updated) on public.kb_documents to authenticated;
grant update (title, source_url, body, last_updated) on public.kb_documents to authenticated;
grant select on public.kb_chunks to authenticated;

-- Whoever saves a document verifies it; every change of the text queues re-indexing.
create function private.kb_document_saved()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is not null then
    new.verified_by := auth.uid();
  end if;
  new.updated_at := now();
  if tg_op = 'INSERT' or new.body is distinct from old.body or new.title is distinct from old.title then
    new.status := 'queued';
  end if;
  return new;
end;
$$;
create trigger kb_document_saved before insert or update on public.kb_documents
  for each row execute function private.kb_document_saved();

create function private.kb_document_queue()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'queued' then
    perform public.enqueue_job('ingest_kb_document', new.id);
  end if;
  return null;
end;
$$;
create trigger kb_document_queue after insert or update on public.kb_documents
  for each row execute function private.kb_document_queue();

-- Hybrid retrieval: any query word (OR) ranked by ts_rank_cd, plus embedding similarity.
-- Runs as the caller, so students only ever see their own college's documents.
create function public.kb_search(
  p_college_id uuid,
  p_query text,
  p_query_embedding extensions.vector(384) default null,
  p_limit integer default 8
)
returns table (
  kind text, id uuid, title text, text text, source_url text, last_updated date,
  fts_rank real, similarity real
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
                else 1 - (c.embedding operator(extensions.<=>) p_query_embedding) end::real as similarity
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
           0::real
    from public.announcements a
    cross join q
    where a.college_id = p_college_id and a.state in ('confirmed', 'official')
      and q.tsq is not null and to_tsvector('english', concat_ws(' ', a.title, a.body)) @@ q.tsq
  )
  select * from (select * from chunks union all select * from news) hits
  order by fts_rank + similarity desc
  limit greatest(1, least(p_limit, 20));
$$;
grant execute on function public.kb_search(uuid, text, extensions.vector, integer) to authenticated, service_role;
