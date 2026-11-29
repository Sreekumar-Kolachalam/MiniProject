-- StudyPilot core schema.
-- Every table: uuid primary key, created_at / updated_at (kept fresh by trigger).
-- Row-level security policies live in the next migration.

create extension if not exists vector with schema extensions;

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------
create type public.user_role as enum ('student', 'rep', 'faculty', 'admin');
create type public.paper_status as enum ('queued', 'processing', 'done', 'failed', 'review');
create type public.visibility as enum ('shared', 'private');
create type public.announcement_state as enum ('unverified', 'confirmed', 'official');
create type public.task_kind as enum ('study', 'revision', 'pyq');
create type public.job_status as enum ('queued', 'running', 'done', 'failed');
create type public.target_type as enum ('paper', 'note', 'question', 'announcement');

-- ---------------------------------------------------------------------------
-- updated_at trigger
-- ---------------------------------------------------------------------------
create function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Reference data
-- ---------------------------------------------------------------------------
create table public.universities (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  short_name  text not null unique,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table public.colleges (
  id             uuid primary key default gen_random_uuid(),
  university_id  uuid not null references public.universities (id) on delete restrict,
  name           text not null,
  code           text,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (university_id, name)
);
create index colleges_university_id_idx on public.colleges (university_id);

-- programs = branches (CSE, ECE, ...)
create table public.programs (
  id             uuid primary key default gen_random_uuid(),
  university_id  uuid not null references public.universities (id) on delete restrict,
  code           text not null,
  name           text not null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (university_id, code)
);

create table public.subjects (
  id             uuid primary key default gen_random_uuid(),
  university_id  uuid not null references public.universities (id) on delete restrict,
  code           text not null,
  name           text not null,
  scheme_year    smallint not null,
  branch         text not null,
  semester       smallint not null check (semester between 1 and 8),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (university_id, scheme_year, code)
);
create index subjects_university_branch_sem_idx
  on public.subjects (university_id, branch, semester);

-- ---------------------------------------------------------------------------
-- Profiles (one per auth user)
-- ---------------------------------------------------------------------------
create table public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  name        text,
  college_id  uuid references public.colleges (id) on delete set null,
  branch      text,
  semester    smallint check (semester between 1 and 8),
  role        public.user_role not null default 'student',
  reputation  integer not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index profiles_college_id_idx on public.profiles (college_id);

-- ---------------------------------------------------------------------------
-- Syllabus
-- ---------------------------------------------------------------------------
create table public.syllabus_units (
  id          uuid primary key default gen_random_uuid(),
  subject_id  uuid not null references public.subjects (id) on delete cascade,
  unit_no     smallint not null check (unit_no > 0),
  title       text not null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (subject_id, unit_no)
);

create table public.syllabus_topics (
  id          uuid primary key default gen_random_uuid(),
  unit_id     uuid not null references public.syllabus_units (id) on delete cascade,
  name        text not null,
  keywords    text[] not null default '{}',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (unit_id, name)
);

-- ---------------------------------------------------------------------------
-- Papers and questions
-- ---------------------------------------------------------------------------
create table public.papers (
  id           uuid primary key default gen_random_uuid(),
  subject_id   uuid not null references public.subjects (id) on delete restrict,
  year         smallint not null check (year between 2000 and 2100),
  exam_type    text not null,
  file_path    text not null,
  file_hash    text not null unique,
  status       public.paper_status not null default 'queued',
  uploader_id  uuid default auth.uid() references public.profiles (id) on delete set null,
  visibility   public.visibility not null default 'shared',
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index papers_subject_year_idx on public.papers (subject_id, year);
create index papers_uploader_id_idx on public.papers (uploader_id);
create index papers_status_idx on public.papers (status);

create table public.questions (
  id                 uuid primary key default gen_random_uuid(),
  paper_id           uuid not null references public.papers (id) on delete cascade,
  q_no               text not null,
  part               text,
  text               text not null,
  marks              numeric(4, 1),
  is_or_alternative  boolean not null default false,
  or_group           text,
  unit_id            uuid references public.syllabus_units (id) on delete set null,
  topic_id           uuid references public.syllabus_topics (id) on delete set null,
  tag_method         text,
  tag_confidence     real check (tag_confidence between 0 and 1),
  embedding          extensions.vector(384),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create index questions_paper_id_idx on public.questions (paper_id);
create index questions_unit_id_idx on public.questions (unit_id);
create index questions_topic_id_idx on public.questions (topic_id);
create index questions_embedding_idx
  on public.questions using hnsw (embedding extensions.vector_cosine_ops);

-- ---------------------------------------------------------------------------
-- Notes
-- ---------------------------------------------------------------------------
create table public.notes (
  id           uuid primary key default gen_random_uuid(),
  subject_id   uuid not null references public.subjects (id) on delete restrict,
  unit_id      uuid references public.syllabus_units (id) on delete set null,
  uploader_id  uuid default auth.uid() references public.profiles (id) on delete set null,
  file_path    text not null,
  title        text not null,
  visibility   public.visibility not null default 'shared',
  upvotes      integer not null default 0,
  embedding    extensions.vector(384),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index notes_subject_id_idx on public.notes (subject_id);
create index notes_unit_id_idx on public.notes (unit_id);
create index notes_uploader_id_idx on public.notes (uploader_id);
create index notes_embedding_idx
  on public.notes using hnsw (embedding extensions.vector_cosine_ops);

-- ---------------------------------------------------------------------------
-- Announcements and community signals
-- ---------------------------------------------------------------------------
create table public.announcements (
  id          uuid primary key default gen_random_uuid(),
  subject_id  uuid references public.subjects (id) on delete set null,
  college_id  uuid not null references public.colleges (id) on delete cascade,
  title       text not null,
  body        text,
  deadline    timestamptz,
  source      text,
  state       public.announcement_state not null default 'unverified',
  author_id   uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index announcements_college_deadline_idx on public.announcements (college_id, deadline);
create index announcements_subject_id_idx on public.announcements (subject_id);

create table public.confirmations (
  id               uuid primary key default gen_random_uuid(),
  announcement_id  uuid not null references public.announcements (id) on delete cascade,
  user_id          uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (announcement_id, user_id)
);
create index confirmations_user_id_idx on public.confirmations (user_id);

-- target_id is polymorphic (paper / note / question / announcement), so no FK.
create table public.votes (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  target_type  public.target_type not null,
  target_id    uuid not null,
  value        smallint not null check (value in (-1, 1)),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (user_id, target_type, target_id)
);
create index votes_target_idx on public.votes (target_type, target_id);

create table public.flags (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  target_type  public.target_type not null,
  target_id    uuid not null,
  reason       text not null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (user_id, target_type, target_id)
);
create index flags_target_idx on public.flags (target_type, target_id);

-- ---------------------------------------------------------------------------
-- Private per-user planning data
-- ---------------------------------------------------------------------------
create table public.exams (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  subject_id  uuid not null references public.subjects (id) on delete cascade,
  exam_date   date not null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (user_id, subject_id)
);

create table public.topic_confidence (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  topic_id    uuid not null references public.syllabus_topics (id) on delete cascade,
  score       smallint not null check (score between 1 and 5),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (user_id, topic_id)
);

create table public.study_plans (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  subject_id    uuid not null references public.subjects (id) on delete cascade,
  generated_at  timestamptz not null default now(),
  basis         jsonb not null default '{}',
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index study_plans_user_subject_idx on public.study_plans (user_id, subject_id);

create table public.plan_tasks (
  id          uuid primary key default gen_random_uuid(),
  plan_id     uuid not null references public.study_plans (id) on delete cascade,
  date        date not null,
  topic_id    uuid references public.syllabus_topics (id) on delete set null,
  minutes     integer not null check (minutes > 0),
  kind        public.task_kind not null,
  reason      text,
  done        boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index plan_tasks_plan_date_idx on public.plan_tasks (plan_id, date);

-- ---------------------------------------------------------------------------
-- Notifications
-- ---------------------------------------------------------------------------
create table public.notification_prefs (
  id                  uuid primary key default gen_random_uuid(),
  user_id             uuid not null unique default auth.uid() references public.profiles (id) on delete cascade,
  email_enabled       boolean not null default true,
  push_enabled        boolean not null default false,
  deadline_reminders  boolean not null default true,
  plan_reminders      boolean not null default true,
  quiet_hours_start   time,
  quiet_hours_end     time,
  timezone            text not null default 'Asia/Kolkata',
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

create table public.notifications (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  type        text not null,
  payload     jsonb not null default '{}',
  send_at     timestamptz not null default now(),
  sent_at     timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index notifications_user_id_idx on public.notifications (user_id);
-- the sender polls for due, unsent notifications
create index notifications_due_idx on public.notifications (send_at) where sent_at is null;

-- ---------------------------------------------------------------------------
-- Background jobs (service role only)
-- ---------------------------------------------------------------------------
create table public.jobs (
  id          uuid primary key default gen_random_uuid(),
  type        text not null,
  target_id   uuid,
  status      public.job_status not null default 'queued',
  attempts    integer not null default 0,
  error       text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index jobs_status_created_idx on public.jobs (status, created_at);

-- ---------------------------------------------------------------------------
-- Attach the updated_at trigger to every public table that has the column
-- ---------------------------------------------------------------------------
do $$
declare
  t text;
begin
  for t in
    select c.table_name
    from information_schema.columns c
    join information_schema.tables tb
      on tb.table_schema = c.table_schema and tb.table_name = c.table_name
    where c.table_schema = 'public'
      and c.column_name = 'updated_at'
      and tb.table_type = 'BASE TABLE'
  loop
    execute format(
      'create trigger set_updated_at before update on public.%I
         for each row execute function public.set_updated_at()', t);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Create a profile row whenever a new auth user signs up
-- ---------------------------------------------------------------------------
create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'name', new.email));
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
