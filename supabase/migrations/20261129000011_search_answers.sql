-- Step 3.4: full-text + vector search, and example answers.

-- ---------------------------------------------------------------------------
-- Full-text search columns
-- ---------------------------------------------------------------------------
alter table public.questions
  add column fts tsvector generated always as (to_tsvector('english', coalesce(text, ''))) stored;
create index questions_fts_idx on public.questions using gin (fts);

alter table public.notes
  add column fts tsvector generated always as (
    setweight(to_tsvector('english', coalesce(title, '')), 'A')
    || setweight(to_tsvector('english', coalesce(content_text, '')), 'C')
  ) stored;
create index notes_fts_idx on public.notes using gin (fts);

-- array_to_string isn't immutable, so keywords are folded in with a small immutable helper.
create function private.words(p_items text[])
returns text
language sql
immutable
as $$ select coalesce(string_agg(x, ' '), '') from unnest(p_items) as x $$;

alter table public.syllabus_topics
  add column fts tsvector generated always as (
    setweight(to_tsvector('english', coalesce(name, '')), 'A')
    || setweight(to_tsvector('english', private.words(keywords)), 'B')
  ) stored;
create index syllabus_topics_fts_idx on public.syllabus_topics using gin (fts);

-- ---------------------------------------------------------------------------
-- Example answers (by reps / faculty / admins), with votes
-- ---------------------------------------------------------------------------
alter type public.target_type add value if not exists 'answer';

create table public.example_answers (
  id           uuid primary key default gen_random_uuid(),
  question_id  uuid references public.questions (id) on delete cascade,
  topic_id     uuid references public.syllabus_topics (id) on delete cascade,
  author_id    uuid default auth.uid() references public.profiles (id) on delete set null,
  body         text not null check (char_length(body) between 20 and 6000),
  upvotes      integer not null default 0,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  check ((question_id is null) <> (topic_id is null))
);
create index example_answers_question_idx on public.example_answers (question_id);
create index example_answers_topic_idx on public.example_answers (topic_id);
create trigger set_updated_at before update on public.example_answers
  for each row execute function public.set_updated_at();

alter table public.example_answers enable row level security;
create policy "example_answers: read with the question or topic" on public.example_answers
  for select to authenticated
  using (
    (question_id is not null and exists (select 1 from public.questions q where q.id = question_id))
    or topic_id is not null
  );
create policy "example_answers: reps, faculty and admins add" on public.example_answers
  for insert to authenticated
  with check (
    author_id = (select auth.uid())
    and private.my_role() in ('rep', 'faculty', 'admin')
    and not private.is_banned()
    and (question_id is null or exists (select 1 from public.questions q where q.id = question_id))
  );
create policy "example_answers: author or admin deletes" on public.example_answers
  for delete to authenticated
  using (author_id = (select auth.uid()) or private.is_admin());
revoke update on public.example_answers from authenticated;
grant update (body) on public.example_answers to authenticated;
create policy "example_answers: author edits" on public.example_answers
  for update to authenticated
  using (author_id = (select auth.uid())) with check (author_id = (select auth.uid()));
revoke all on public.example_answers from anon;

-- Keep the answer's score in step with its votes.
create function private.answer_vote_changed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_answer uuid := coalesce(new.target_id, old.target_id);
begin
  if coalesce(new.target_type, old.target_type)::text <> 'answer' then
    return coalesce(new, old);
  end if;
  update public.example_answers a
  set upvotes = coalesce((select sum(v.value) from public.votes v
                          where v.target_type = 'answer' and v.target_id = v_answer), 0)
  where a.id = v_answer;
  return coalesce(new, old);
end;
$$;
create trigger answer_vote_changed
  after insert or update or delete on public.votes
  for each row execute function private.answer_vote_changed();

-- ---------------------------------------------------------------------------
-- search_content: one ranked list over questions, notes and topics.
-- SECURITY INVOKER: runs as the student, so RLS hides what they may not see.
-- ---------------------------------------------------------------------------
create function public.search_content(
  p_query            text,
  p_query_embedding  extensions.vector(384) default null,
  p_subject_id       uuid default null,
  p_unit_no          integer default null,
  p_types            text[] default array['question', 'note', 'topic'],
  p_limit            integer default 30
)
returns table (
  kind         text,
  id           uuid,
  title        text,
  snippet      text,
  subject_id   uuid,
  subject_code text,
  unit_no      smallint,
  topic_name   text,
  year         smallint,
  source       text,
  votes        integer,
  score        real
)
language sql
stable
set search_path = ''
as $$
  with q as (
    select websearch_to_tsquery('english', coalesce(p_query, '')) as tsq
  ),
  questions(kind, id, title, snippet, subject_id, subject_code, unit_no, topic_name, year, source, votes, score) as (
    select 'question'::text, qu.id, left(qu.text, 140), qu.text, s.id, s.code, u.unit_no, t.name,
           p.year, (p.year || ' ' || p.exam_type || ' paper'), 0,
           (ts_rank_cd(qu.fts, q.tsq, 1 | 32)  -- 1: shorter, focused text ranks higher
             + case when p_query_embedding is not null and qu.embedding is not null
                    then greatest(0, 1 - (qu.embedding operator(extensions.<=>) p_query_embedding)) * 0.5
                    else 0 end)::real
    from public.questions qu
    join public.papers p on p.id = qu.paper_id
    join public.subjects s on s.id = p.subject_id
    left join public.syllabus_units u on u.id = qu.unit_id
    left join public.syllabus_topics t on t.id = qu.topic_id
    cross join q
    where 'question' = any (p_types)
      and p.status = 'done'
      and (p_subject_id is null or s.id = p_subject_id)
      and (p_unit_no is null or u.unit_no = p_unit_no)
      and (qu.fts @@ q.tsq
           or (p_query_embedding is not null and qu.embedding is not null
               and 1 - (qu.embedding operator(extensions.<=>) p_query_embedding) > 0.55))
  ),
  notes(kind, id, title, snippet, subject_id, subject_code, unit_no, topic_name, year, source, votes, score) as (
    select 'note'::text, n.id, n.title, left(coalesce(n.content_text, n.title), 240), s.id, s.code,
           u.unit_no, t.name, null::smallint,
           coalesce('notes by ' || pr.name, 'notes by a student'), n.upvotes,
           (ts_rank_cd(n.fts, q.tsq, 1 | 32) * (1 + greatest(n.upvotes, 0) * 0.1)
             + case when p_query_embedding is not null and n.embedding is not null
                    then greatest(0, 1 - (n.embedding operator(extensions.<=>) p_query_embedding)) * 0.5
                    else 0 end)::real
    from public.notes n
    join public.subjects s on s.id = n.subject_id
    left join public.syllabus_units u on u.id = n.unit_id
    left join public.syllabus_topics t on t.id = n.topic_id
    left join public.profiles pr on pr.id = n.uploader_id
    cross join q
    where 'note' = any (p_types)
      and n.status = 'done'
      and (p_subject_id is null or s.id = p_subject_id)
      and (p_unit_no is null or u.unit_no = p_unit_no)
      and (n.fts @@ q.tsq
           or (p_query_embedding is not null and n.embedding is not null
               and 1 - (n.embedding operator(extensions.<=>) p_query_embedding) > 0.55))
  ),
  topics(kind, id, title, snippet, subject_id, subject_code, unit_no, topic_name, year, source, votes, score) as (
    select 'topic'::text, t.id, t.name, 'Unit ' || u.unit_no || ': ' || u.title, s.id, s.code,
           u.unit_no, t.name, null::smallint, 'syllabus', 0,
           (ts_rank_cd(t.fts, q.tsq, 32))::real
    from public.syllabus_topics t
    join public.syllabus_units u on u.id = t.unit_id
    join public.subjects s on s.id = u.subject_id
    cross join q
    where 'topic' = any (p_types)
      and (p_subject_id is null or s.id = p_subject_id)
      and (p_unit_no is null or u.unit_no = p_unit_no)
      and t.fts @@ q.tsq
  )
  select * from (
    select * from questions union all select * from notes union all select * from topics
  ) all_hits
  order by score desc, kind
  limit greatest(least(p_limit, 100), 1);
$$;
revoke all on function public.search_content(text, extensions.vector, uuid, integer, text[], integer) from public, anon;
grant execute on function public.search_content(text, extensions.vector, uuid, integer, text[], integer) to authenticated;
