-- Row-level security for every table.
-- Rules:
--   * private per-user tables: only the owner can read/write
--   * papers / notes: shared rows readable within the same university, private rows only by uploader
--   * announcements: readable within the same college, insert by any logged-in user,
--     state changes only through server-side functions
--   * reference tables: readable by every logged-in user, writable only by admins
--   * jobs: service role only (no policies)
-- The service role bypasses RLS, so background workers are unaffected.

-- ---------------------------------------------------------------------------
-- Helpers (in a schema PostgREST does not expose)
-- ---------------------------------------------------------------------------
create schema if not exists private;
grant usage on schema private to authenticated;

create function private.current_college_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p.college_id from public.profiles p where p.id = auth.uid();
$$;

create function private.current_university_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select c.university_id
  from public.profiles p
  join public.colleges c on c.id = p.college_id
  where p.id = auth.uid();
$$;

create function private.my_role()
returns public.user_role
language sql
stable
security definer
set search_path = ''
as $$
  select p.role from public.profiles p where p.id = auth.uid();
$$;

create function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(private.my_role() = 'admin', false);
$$;

create function private.subject_in_my_university(p_subject_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.subjects s
    where s.id = p_subject_id
      and s.university_id = private.current_university_id()
  );
$$;

revoke all on all functions in schema private from public;
grant execute on all functions in schema private to authenticated;

-- ---------------------------------------------------------------------------
-- Enable RLS everywhere
-- ---------------------------------------------------------------------------
alter table public.universities       enable row level security;
alter table public.colleges           enable row level security;
alter table public.programs           enable row level security;
alter table public.subjects           enable row level security;
alter table public.syllabus_units     enable row level security;
alter table public.syllabus_topics    enable row level security;
alter table public.profiles           enable row level security;
alter table public.papers             enable row level security;
alter table public.questions          enable row level security;
alter table public.notes              enable row level security;
alter table public.announcements      enable row level security;
alter table public.confirmations      enable row level security;
alter table public.votes              enable row level security;
alter table public.flags              enable row level security;
alter table public.exams              enable row level security;
alter table public.topic_confidence   enable row level security;
alter table public.study_plans        enable row level security;
alter table public.plan_tasks         enable row level security;
alter table public.notification_prefs enable row level security;
alter table public.notifications      enable row level security;
alter table public.jobs               enable row level security;

-- Nothing is readable without logging in.
revoke all on all tables in schema public from anon;

-- ---------------------------------------------------------------------------
-- Reference tables: read for all logged-in users, write for admins
-- ---------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array[
    'universities', 'colleges', 'programs', 'subjects', 'syllabus_units', 'syllabus_topics'
  ]
  loop
    execute format(
      'create policy "%1$s: read for logged-in users" on public.%1$I
         for select to authenticated using (true)', t);
    execute format(
      'create policy "%1$s: admin insert" on public.%1$I
         for insert to authenticated with check (private.is_admin())', t);
    execute format(
      'create policy "%1$s: admin update" on public.%1$I
         for update to authenticated using (private.is_admin()) with check (private.is_admin())', t);
    execute format(
      'create policy "%1$s: admin delete" on public.%1$I
         for delete to authenticated using (private.is_admin())', t);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Profiles: read own + same college; update own non-privileged columns only.
-- Rows are created by the on_auth_user_created trigger; role and reputation
-- are changed only by the server (service role).
-- ---------------------------------------------------------------------------
create policy "profiles: read own or same college" on public.profiles
  for select to authenticated
  using (
    id = (select auth.uid())
    or (college_id is not null and college_id = private.current_college_id())
  );

create policy "profiles: update own" on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

revoke insert, update, delete on public.profiles from authenticated;
grant update (name, college_id, branch, semester) on public.profiles to authenticated;

-- ---------------------------------------------------------------------------
-- Private per-user tables: owner only
-- ---------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array[
    'exams', 'topic_confidence', 'study_plans', 'notification_prefs', 'notifications'
  ]
  loop
    execute format(
      'create policy "%1$s: owner only" on public.%1$I
         for all to authenticated
         using (user_id = (select auth.uid()))
         with check (user_id = (select auth.uid()))', t);
  end loop;
end;
$$;

-- plan_tasks has no user_id; ownership comes from its plan.
create policy "plan_tasks: owner only" on public.plan_tasks
  for all to authenticated
  using (
    exists (
      select 1 from public.study_plans sp
      where sp.id = plan_id and sp.user_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1 from public.study_plans sp
      where sp.id = plan_id and sp.user_id = (select auth.uid())
    )
  );

-- ---------------------------------------------------------------------------
-- Papers and notes: shared within university, private to uploader.
-- Users insert as themselves; processing status / upvotes are server-owned.
-- ---------------------------------------------------------------------------
create policy "papers: read shared in my university or own" on public.papers
  for select to authenticated
  using (
    uploader_id = (select auth.uid())
    or (visibility = 'shared' and private.subject_in_my_university(subject_id))
  );

create policy "papers: insert own, queued" on public.papers
  for insert to authenticated
  with check (uploader_id = (select auth.uid()) and status = 'queued');

create policy "papers: update own" on public.papers
  for update to authenticated
  using (uploader_id = (select auth.uid()))
  with check (uploader_id = (select auth.uid()));

create policy "papers: delete own" on public.papers
  for delete to authenticated
  using (uploader_id = (select auth.uid()));

revoke update on public.papers from authenticated;
grant update (year, exam_type, visibility) on public.papers to authenticated;

create policy "notes: read shared in my university or own" on public.notes
  for select to authenticated
  using (
    uploader_id = (select auth.uid())
    or (visibility = 'shared' and private.subject_in_my_university(subject_id))
  );

create policy "notes: insert own" on public.notes
  for insert to authenticated
  with check (uploader_id = (select auth.uid()) and upvotes = 0);

create policy "notes: update own" on public.notes
  for update to authenticated
  using (uploader_id = (select auth.uid()))
  with check (uploader_id = (select auth.uid()));

create policy "notes: delete own" on public.notes
  for delete to authenticated
  using (uploader_id = (select auth.uid()));

revoke update on public.notes from authenticated;
grant update (title, unit_id, visibility) on public.notes to authenticated;

-- Questions are written by the AI service only; readable when the paper is.
create policy "questions: read when paper is readable" on public.questions
  for select to authenticated
  using (exists (select 1 from public.papers p where p.id = paper_id));

revoke insert, update, delete on public.questions from authenticated;

-- ---------------------------------------------------------------------------
-- Announcements: same college; insert by anyone logged in; no direct updates.
-- ---------------------------------------------------------------------------
create policy "announcements: read same college" on public.announcements
  for select to authenticated
  using (college_id = private.current_college_id());

create policy "announcements: insert as self, unverified, own college" on public.announcements
  for insert to authenticated
  with check (
    author_id = (select auth.uid())
    and state = 'unverified'
    and college_id = private.current_college_id()
  );

create policy "announcements: author can delete" on public.announcements
  for delete to authenticated
  using (author_id = (select auth.uid()));

-- No update policy and no update grant: state changes go through the
-- functions below (or the service role).
revoke update on public.announcements from authenticated;

-- Confirmations: one per user per announcement, not by the author.
create policy "confirmations: read for visible announcements" on public.confirmations
  for select to authenticated
  using (exists (select 1 from public.announcements a where a.id = announcement_id));

create policy "confirmations: insert own, not on own announcement" on public.confirmations
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.announcements a
      where a.id = announcement_id
        and a.author_id is distinct from (select auth.uid())
    )
  );

revoke update on public.confirmations from authenticated;

-- Votes and flags: users manage only their own.
create policy "votes: owner only" on public.votes
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "flags: read own" on public.flags
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy "flags: insert own" on public.flags
  for insert to authenticated
  with check (user_id = (select auth.uid()));

-- Jobs: RLS on, no policies, no grants -> service role only.
revoke all on public.jobs from authenticated;

-- ---------------------------------------------------------------------------
-- Server functions for announcement state
-- ---------------------------------------------------------------------------
-- Confirmations needed before an unverified announcement becomes "confirmed".
create function private.confirmation_threshold()
returns integer
language sql
immutable
as $$ select 3 $$;

-- After each confirmation, promote unverified -> confirmed at the threshold.
create function private.promote_on_confirmation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.announcements a
  set state = 'confirmed'
  where a.id = new.announcement_id
    and a.state = 'unverified'
    and (select count(*) from public.confirmations c
         where c.announcement_id = new.announcement_id)
        >= private.confirmation_threshold();
  return new;
end;
$$;

create trigger promote_on_confirmation
  after insert on public.confirmations
  for each row execute function private.promote_on_confirmation();

-- Class reps / faculty of the announcement's college (or admins) mark it official.
create function public.mark_announcement_official(p_announcement_id uuid)
returns public.announcements
language plpgsql
security definer
set search_path = ''
as $$
declare
  result public.announcements;
begin
  update public.announcements a
  set state = 'official'
  where a.id = p_announcement_id
    and (
      private.is_admin()
      or (
        private.my_role() in ('rep', 'faculty')
        and a.college_id = private.current_college_id()
      )
    )
  returning a.* into result;

  if result.id is null then
    raise exception 'not allowed or announcement not found'
      using errcode = '42501';
  end if;
  return result;
end;
$$;

revoke all on function public.mark_announcement_official(uuid) from public, anon;
grant execute on function public.mark_announcement_official(uuid) to authenticated;
