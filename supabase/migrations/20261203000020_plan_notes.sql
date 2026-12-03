-- Change request #22: a student picks a notes PDF for a subject, and the plan points to the
-- pages for each topic and each past question. Formulas and full-text matching only, no AI.

-- ---------------------------------------------------------------------------
-- Page index of a note (written by the worker's index_note_pages job)
-- ---------------------------------------------------------------------------
alter table public.notes
  add column pages_status text not null default 'none'
    check (pages_status in ('none', 'queued', 'processing', 'done', 'failed')),
  add column page_count integer check (page_count >= 0);

create table public.note_pages (
  note_id     uuid not null references public.notes (id) on delete cascade,
  page_no     integer not null check (page_no between 1 and 1000),
  topic_id    uuid references public.syllabus_topics (id) on delete set null,
  confidence  real,
  text        text not null default '',
  fts         tsvector generated always as (to_tsvector('english', text)) stored,
  primary key (note_id, page_no)
);
create index note_pages_topic_idx on public.note_pages (note_id, topic_id);
create index note_pages_fts_idx on public.note_pages using gin (fts);

alter table public.note_pages enable row level security;
-- Whoever can read the note (own, or shared in their university) can read its pages.
create policy "note_pages: read with the note" on public.note_pages
  for select to authenticated
  using (exists (select 1 from public.notes n where n.id = note_id));
revoke insert, update, delete on public.note_pages from authenticated;
revoke all on public.note_pages from anon;

-- ---------------------------------------------------------------------------
-- The student's chosen PDF per subject
-- ---------------------------------------------------------------------------
create table public.plan_notes (
  user_id     uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  subject_id  uuid not null references public.subjects (id) on delete cascade,
  note_id     uuid not null references public.notes (id) on delete cascade,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  primary key (user_id, subject_id)
);
create index plan_notes_note_idx on public.plan_notes (note_id);
create trigger set_updated_at before update on public.plan_notes
  for each row execute function public.set_updated_at();

-- A note the student can read, of this subject, a PDF, and not failed. Notes not processed yet
-- are fine: choosing one makes the AI service process it (POST /notes/{id}/pages), so this works
-- without a background worker.
create function private.can_plan_with(p_note uuid, p_subject uuid)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select exists (
    select 1 from public.notes n
    where n.id = p_note and n.subject_id = p_subject
      and n.file_path like '%.pdf' and n.status <> 'failed'
  )
$$;

alter table public.plan_notes enable row level security;
create policy "plan_notes: own" on public.plan_notes
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and private.can_plan_with(note_id, subject_id));
revoke all on public.plan_notes from anon;

create trigger rate_limit before insert on public.plan_notes
  for each row execute function private.rate_limit_insert('notes chosen for a plan', '50', '1 day');

-- Choosing a note that has no page index yet queues one (once).
create function private.queue_note_pages()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.notes set pages_status = 'queued'
  where id = new.note_id and pages_status in ('none', 'failed');
  if found then
    perform public.enqueue_job('index_note_pages', new.note_id);
  end if;
  return new;
end;
$$;
create trigger queue_note_pages after insert or update of note_id on public.plan_notes
  for each row execute function private.queue_note_pages();

-- ---------------------------------------------------------------------------
-- A student's own corrections: "for this topic, the right pages are ..."
-- ---------------------------------------------------------------------------
create table public.plan_note_fixes (
  user_id     uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  note_id     uuid not null references public.notes (id) on delete cascade,
  topic_id    uuid not null references public.syllabus_topics (id) on delete cascade,
  pages       integer[] not null
    check (cardinality(pages) between 1 and 60 and 0 < all (pages) and 1000 >= all (pages)),
  updated_at  timestamptz not null default now(),
  primary key (user_id, note_id, topic_id)
);
create trigger set_updated_at before update on public.plan_note_fixes
  for each row execute function public.set_updated_at();

alter table public.plan_note_fixes enable row level security;
create policy "plan_note_fixes: own" on public.plan_note_fixes
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.notes n where n.id = note_id)
  );
revoke all on public.plan_note_fixes from anon;

create trigger rate_limit before insert on public.plan_note_fixes
  for each row execute function private.rate_limit_insert('page fixes', '200', '1 day');

-- ---------------------------------------------------------------------------
-- Which pages answer a past question: the share of the question's key words on the page
-- (exam words like "explain" or "neat diagram" don't count). Runs as the student, so RLS on
-- notes, pages and questions applies.
-- ---------------------------------------------------------------------------
create function private.key_words(p_text text)
returns text[]
language sql
immutable
set search_path = ''
as $$
  select coalesce(array_agg(w.lexeme order by w.lexeme), '{}')
  from unnest(pg_catalog.to_tsvector('english'::regconfig, coalesce(p_text, ''))) as w
  where w.lexeme <> all (
    select s.lexeme from unnest(pg_catalog.to_tsvector('english'::regconfig,
      'explain discuss describe write short notes note neat diagram diagrams briefly brief '
      || 'differentiate difference between list define definition marks what give example '
      || 'examples illustrate suitable detail details various types advantages disadvantages '
      || 'compare outline state mention justify answer question'
    )) as s
  )
    and length(w.lexeme) > 1
    and w.lexeme !~ '^[0-9]+$'
$$;

create function public.note_pages_for_questions(p_note uuid, p_questions uuid[])
returns table (question_id uuid, page_no integer, score real)
language sql
stable
security invoker
set search_path = ''
as $$
  with q as (
    select qu.id, private.key_words(qu.text) as words
    from public.questions qu
    where qu.id = any (p_questions[1:50])
  ),
  p as (
    select np.page_no, tsvector_to_array(np.fts) as words
    from public.note_pages np
    where np.note_id = p_note
  ),
  scored as (
    select q.id, p.page_no,
           cardinality(array(select unnest(q.words) intersect select unnest(p.words))) as hits,
           cardinality(q.words) as total
    from q cross join p
    where cardinality(q.words) > 0
  ),
  ranked as (
    select id, page_no, (hits::real / total) as score,
           row_number() over (partition by id order by hits desc, page_no) as rn
    from scored
    where hits >= least(2, total) and hits::real / total >= 0.5
  )
  select id, page_no, score from ranked where rn <= 2 order by id, rn
$$;
revoke all on function public.note_pages_for_questions(uuid, uuid[]) from public, anon;
grant execute on function public.note_pages_for_questions(uuid, uuid[]) to authenticated;
