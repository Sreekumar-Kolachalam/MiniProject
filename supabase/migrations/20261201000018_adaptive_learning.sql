-- Change requests #13-#15 (teacher's feedback, 1 Dec 2026). Decision 0017.
--  #15 a third AI choice: StudyPilot's built-in AI ('builtin'), chosen by the student.
--  #13 check-ins after tasks and quick self-checks per topic, for the learner model.
--  #14 AI tutor chats.
-- Every new table holds personal data: owner-only RLS, covered by supabase/tests/adaptive.sql.

-- ---------------------------------------------------------------------------
-- #15 Built-in AI
-- ---------------------------------------------------------------------------
alter table public.llm_settings drop constraint llm_settings_mode_check;
alter table public.llm_settings add constraint llm_settings_mode_check
  check (mode in ('standard', 'builtin', 'own_key'));
alter table public.llm_settings drop constraint own_key_needs_a_key;
alter table public.llm_settings add constraint own_key_needs_a_key
  check (mode <> 'own_key' or secret_id is not null);

-- A student without a saved key can still create their row to pick standard or built-in.
-- (The existing check `own_key_needs_a_key` stops 'own_key' without a key in Vault.)
create policy "llm_settings: create own" on public.llm_settings
  for insert to authenticated with check (user_id = (select auth.uid()) and mode <> 'own_key' and secret_id is null);
grant insert (user_id, mode, updated_at) on public.llm_settings to authenticated;

-- Students who had switched on "AI features" (the server AI) now have that as their choice.
insert into public.llm_settings (user_id, mode)
select p.user_id, 'builtin' from public.ai_prefs p where p.ai_features
on conflict (user_id) do update set mode = 'builtin'
  where public.llm_settings.mode = 'standard';

-- ---------------------------------------------------------------------------
-- #13 Check-ins: how long a task really took and how well the student understands it now
-- ---------------------------------------------------------------------------
create table public.task_checkins (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  task_id         uuid unique references public.plan_tasks (id) on delete set null,
  subject_id      uuid not null references public.subjects (id) on delete cascade,
  topic_id        uuid references public.syllabus_topics (id) on delete cascade,
  kind            public.task_kind not null,
  planned_minutes integer not null check (planned_minutes between 1 and 600),
  actual_minutes  integer not null check (actual_minutes between 1 and 600),
  understanding   smallint check (understanding between 1 and 5),
  created_at      timestamptz not null default now()
);
create index task_checkins_user_idx on public.task_checkins (user_id, created_at desc);
create index task_checkins_topic_idx on public.task_checkins (topic_id);

-- Quick checks: self-marked past questions, or the tutor's check question.
create table public.topic_checks (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  topic_id   uuid not null references public.syllabus_topics (id) on delete cascade,
  score      smallint not null check (score >= 0),
  out_of     smallint not null check (out_of between 1 and 20),
  source     text not null default 'self' check (source in ('self', 'tutor')),
  created_at timestamptz not null default now(),
  check (score <= out_of)
);
create index topic_checks_user_topic_idx on public.topic_checks (user_id, topic_id, created_at desc);

-- ---------------------------------------------------------------------------
-- #14 AI tutor chats
-- ---------------------------------------------------------------------------
create table public.tutor_chats (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  subject_id  uuid not null references public.subjects (id) on delete cascade,
  topic_id    uuid references public.syllabus_topics (id) on delete set null,
  question_id uuid references public.questions (id) on delete set null,
  title       text not null check (char_length(title) between 1 and 200),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index tutor_chats_user_idx on public.tutor_chats (user_id, updated_at desc);

create table public.tutor_messages (
  id         uuid primary key default gen_random_uuid(),
  chat_id    uuid not null references public.tutor_chats (id) on delete cascade,
  role       text not null check (role in ('student', 'tutor')),
  content    text not null check (char_length(content) between 1 and 8000),
  created_at timestamptz not null default now()
);
create index tutor_messages_chat_idx on public.tutor_messages (chat_id, created_at);

-- ---------------------------------------------------------------------------
-- Row-level security: each student sees and changes only their own rows.
-- ---------------------------------------------------------------------------
alter table public.task_checkins  enable row level security;
alter table public.topic_checks   enable row level security;
alter table public.tutor_chats    enable row level security;
alter table public.tutor_messages enable row level security;

create policy "task_checkins: owner only" on public.task_checkins for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "topic_checks: owner only" on public.topic_checks for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "tutor_chats: owner only" on public.tutor_chats for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "tutor_messages: owner only" on public.tutor_messages for all to authenticated
  using (exists (select 1 from public.tutor_chats c where c.id = chat_id and c.user_id = (select auth.uid())))
  with check (exists (select 1 from public.tutor_chats c where c.id = chat_id and c.user_id = (select auth.uid())));

-- A check-in may only point at the student's own task.
create function private.checkin_task_is_mine()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.task_id is not null and not exists (
    select 1 from public.plan_tasks t join public.study_plans p on p.id = t.plan_id
    where t.id = new.task_id and p.user_id = new.user_id
  ) then
    raise exception 'task not found' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger task_checkins_task_is_mine before insert or update on public.task_checkins
  for each row execute function private.checkin_task_is_mine();

revoke all on public.task_checkins, public.topic_checks, public.tutor_chats, public.tutor_messages from anon;
grant select, insert, update, delete on public.task_checkins, public.topic_checks, public.tutor_chats, public.tutor_messages to authenticated;
grant all on public.task_checkins, public.topic_checks, public.tutor_chats, public.tutor_messages to service_role;

-- ---------------------------------------------------------------------------
-- Topic difficulty from all students: only the median ratio of actual to planned time, and only
-- for topics with check-ins from at least 3 different students (nobody's own rows are exposed).
-- ---------------------------------------------------------------------------
create function public.topic_difficulty(p_subject_id uuid)
returns table (topic_id uuid, ratio real, students integer)
language sql
stable
security definer
set search_path = ''
as $$
  with per_student as (
    select c.topic_id, c.user_id, avg(c.actual_minutes::real / c.planned_minutes) as ratio
    from public.task_checkins c
    where c.subject_id = p_subject_id and c.kind = 'study' and c.topic_id is not null
    group by c.topic_id, c.user_id
  )
  select s.topic_id,
         (percentile_cont(0.5) within group (order by s.ratio))::real,
         count(*)::integer
  from per_student s
  group by s.topic_id
  having count(*) >= 3;
$$;
revoke all on function public.topic_difficulty(uuid) from public, anon;
grant execute on function public.topic_difficulty(uuid) to authenticated, service_role;

-- Insert limits (decision 0013): check-ins and quick checks are cheap but shouldn't be spammed.
create trigger rate_limit before insert on public.task_checkins
  for each row execute function private.rate_limit_insert('check-ins', '200', '1 day');
create trigger rate_limit before insert on public.topic_checks
  for each row execute function private.rate_limit_insert('quick checks', '100', '1 day');
