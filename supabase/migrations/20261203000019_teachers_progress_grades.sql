-- Change requests #16-#18 (3 Dec 2026):
--   #17 the real college, teacher accounts approved by an admin, "By teacher" uploads
--   #16 students can share their progress with their college's teachers (off by default)
--   #18 subject credits and private grade entries for the SGPA calculator

-- ===========================================================================
-- #17 The real college: the seed's demo college becomes RYMEC. Existing accounts, posts and
-- documents keep their college id, so they move with it. (The demo "Ask the college"
-- documents were only ever loaded locally for the eval; none exist on the live site.)
-- ===========================================================================
update public.colleges
set name = 'Rao Bahadur Y Mahabaleswarappa Engineering College', code = 'RYMEC'
where id = '00000000-0000-0000-0000-000000000002';

-- ===========================================================================
-- #17 Teacher requests: picking "Teacher" at sign-up asks an admin to approve.
-- Until then the account is a student account. Approval sets profiles.role = 'faculty'.
-- ===========================================================================
create table public.teacher_requests (
  user_id     uuid primary key default auth.uid() references public.profiles (id) on delete cascade,
  college_id  uuid references public.colleges (id) on delete set null,
  status      text not null default 'pending' check (status in ('pending', 'approved', 'declined')),
  created_at  timestamptz not null default now(),
  decided_at  timestamptz,
  decided_by  uuid references public.profiles (id) on delete set null
);
alter table public.teacher_requests enable row level security;

create policy "teacher_requests: read own" on public.teacher_requests
  for select to authenticated using (user_id = (select auth.uid()));
create policy "teacher_requests: ask for yourself" on public.teacher_requests
  for insert to authenticated with check (user_id = (select auth.uid()) and status = 'pending');
create policy "teacher_requests: withdraw your own" on public.teacher_requests
  for delete to authenticated using (user_id = (select auth.uid()) and status <> 'approved');
revoke all on public.teacher_requests from anon, authenticated;
grant select, delete on public.teacher_requests to authenticated;
grant insert (user_id) on public.teacher_requests to authenticated;

-- The college comes from the profile and the status is always 'pending', whatever is sent.
create function private.teacher_request_defaults()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.college_id := (select p.college_id from public.profiles p where p.id = new.user_id);
  new.status := 'pending';
  new.decided_at := null;
  new.decided_by := null;
  return new;
end;
$$;
create trigger defaults before insert on public.teacher_requests
  for each row execute function private.teacher_request_defaults();

-- Admins: the open requests, and approve / decline.
create function public.teacher_request_queue()
returns table (user_id uuid, name text, college text, created_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  return query
    select r.user_id, coalesce(p.name, 'No name yet'), coalesce(c.name, 'No college yet'), r.created_at
    from public.teacher_requests r
    join public.profiles p on p.id = r.user_id
    left join public.colleges c on c.id = r.college_id
    where r.status = 'pending'
    order by r.created_at;
end;
$$;
revoke all on function public.teacher_request_queue() from public, anon;
grant execute on function public.teacher_request_queue() to authenticated;

create function public.decide_teacher_request(p_user uuid, p_approve boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  update public.teacher_requests
  set status = case when p_approve then 'approved' else 'declined' end,
      decided_at = now(), decided_by = auth.uid()
  where user_id = p_user and status = 'pending';
  if not found then
    raise exception 'no open request for this user' using errcode = 'P0002';
  end if;
  if p_approve then
    update public.profiles set role = 'faculty' where id = p_user and role = 'student';
  end if;
end;
$$;
revoke all on function public.decide_teacher_request(uuid, boolean) from public, anon;
grant execute on function public.decide_teacher_request(uuid, boolean) to authenticated;

-- ===========================================================================
-- #17 "By teacher": set only by the server from the author's role, never from what the
-- browser sends; it never changes after the item is created.
-- ===========================================================================
alter table public.announcements   add column by_teacher boolean not null default false;
alter table public.notes           add column by_teacher boolean not null default false;
alter table public.papers          add column by_teacher boolean not null default false;
alter table public.example_answers add column by_teacher boolean not null default false;

update public.announcements a set by_teacher = true
  from public.profiles p where p.id = a.author_id and p.role = 'faculty';
update public.notes n set by_teacher = true
  from public.profiles p where p.id = n.uploader_id and p.role = 'faculty';
update public.papers x set by_teacher = true
  from public.profiles p where p.id = x.uploader_id and p.role = 'faculty';
update public.example_answers e set by_teacher = true
  from public.profiles p where p.id = e.author_id and p.role = 'faculty';

create function private.set_by_teacher()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_author uuid := coalesce(
    (to_jsonb(new) ->> 'author_id')::uuid, (to_jsonb(new) ->> 'uploader_id')::uuid
  );
begin
  if tg_op = 'UPDATE' then
    new.by_teacher := old.by_teacher;
  else
    new.by_teacher := exists (
      select 1 from public.profiles p where p.id = v_author and p.role = 'faculty'
    );
  end if;
  return new;
end;
$$;
create trigger by_teacher before insert or update on public.announcements
  for each row execute function private.set_by_teacher();
create trigger by_teacher before insert or update on public.notes
  for each row execute function private.set_by_teacher();
create trigger by_teacher before insert or update on public.papers
  for each row execute function private.set_by_teacher();
create trigger by_teacher before insert or update on public.example_answers
  for each row execute function private.set_by_teacher();

-- Notes for a topic: teachers' notes first, then the best voted.
drop function public.list_topic_notes(uuid);
create function public.list_topic_notes(p_topic_id uuid)
returns table (
  id                     uuid,
  title                  text,
  file_path              text,
  visibility             public.visibility,
  score                  integer,
  my_vote                smallint,
  is_mine                boolean,
  contributor            text,
  contributor_reputation integer,
  created_at             timestamptz,
  by_teacher             boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select n.id, n.title, n.file_path, n.visibility, n.upvotes,
         (select v.value from public.votes v
          where v.target_type = 'note' and v.target_id = n.id and v.user_id = auth.uid()),
         n.uploader_id = auth.uid(),
         coalesce(p.name, 'Former student'), coalesce(p.reputation, 0), n.created_at, n.by_teacher
  from public.notes n
  left join public.profiles p on p.id = n.uploader_id
  where n.topic_id = p_topic_id
    and n.status = 'done'
    and (
      n.uploader_id = auth.uid()
      or (n.visibility = 'shared' and private.subject_in_my_university(n.subject_id))
    )
  order by n.by_teacher desc, n.upvotes desc, n.created_at desc;
$$;
revoke all on function public.list_topic_notes(uuid) from public, anon;
grant execute on function public.list_topic_notes(uuid) to authenticated;

-- ===========================================================================
-- #16 Sharing progress with teachers: off by default; the student switches it.
-- Teachers (faculty of the same college) may then read that student's check-ins and quick
-- checks. Nothing else of the student's becomes visible (not plans, chats or grades).
-- ===========================================================================
alter table public.profiles add column share_progress boolean not null default false;
grant update (share_progress) on public.profiles to authenticated;

create function private.shares_progress_with_me(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(private.my_role() = 'faculty', false)
     and exists (
       select 1 from public.profiles p
       where p.id = p_user
         and p.share_progress
         and p.college_id = private.current_college_id()
     );
$$;

create policy "task_checkins: teachers read shared progress" on public.task_checkins
  for select to authenticated using (private.shares_progress_with_me(user_id));
create policy "topic_checks: teachers read shared progress" on public.topic_checks
  for select to authenticated using (private.shares_progress_with_me(user_id));

-- ===========================================================================
-- #18 Credits (official 2022 scheme, docs/sources + dataset/vtu/official/CSE-5th-sem-scheme)
-- and private grade entries.
-- ===========================================================================
alter table public.subjects add column credits smallint check (credits between 0 and 20);
update public.subjects set credits = 4 where code in ('BCS501', 'BCS502', 'BCS503') and scheme_year = 2022;
update public.subjects set credits = 3 where code in ('BCS515C', 'BRMK557') and scheme_year = 2022;

create table public.grade_entries (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  semester      smallint not null check (semester between 1 and 8),
  subject_id    uuid references public.subjects (id) on delete cascade,
  course_code   text check (char_length(course_code) between 1 and 20),
  course_name   text check (char_length(course_name) between 1 and 120),
  credits       smallint not null check (credits between 0 and 20),
  cie_only      boolean not null default false,  -- e.g. the mini project: CIE out of 100, no SEE
  cie           numeric(4, 1) check (cie >= 0 and cie <= 100),
  see           numeric(4, 1) check (see between 0 and 100),  -- the exam paper, out of 100
  target_grade  text check (target_grade in ('O', 'A+', 'A', 'B+', 'B', 'C', 'P')),
  updated_at    timestamptz not null default now(),
  check ((subject_id is null) <> (course_code is null)),
  check (cie_only or cie is null or cie <= 50)
);
create unique index grade_entries_subject_idx on public.grade_entries (user_id, semester, subject_id)
  where subject_id is not null;
create unique index grade_entries_course_idx on public.grade_entries (user_id, semester, course_code)
  where course_code is not null;
alter table public.grade_entries enable row level security;
create policy "grade_entries: own" on public.grade_entries
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Earlier semesters, for the CGPA (the student types each semester's SGPA and credits).
create table public.past_semesters (
  user_id   uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  semester  smallint not null check (semester between 1 and 8),
  sgpa      numeric(4, 2) not null check (sgpa between 0 and 10),
  credits   smallint not null check (credits between 1 and 40),
  primary key (user_id, semester)
);
alter table public.past_semesters enable row level security;
create policy "past_semesters: own" on public.past_semesters
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

revoke all on public.grade_entries, public.past_semesters from anon;

create trigger rate_limit before insert on public.grade_entries
  for each row execute function private.rate_limit_insert('grade entries', '400', '1 day');
create trigger rate_limit before insert on public.past_semesters
  for each row execute function private.rate_limit_insert('past semesters', '100', '1 day');
create trigger rate_limit before insert on public.teacher_requests
  for each row execute function private.rate_limit_insert('teacher requests', '5', '1 day');
create trigger set_updated_at before update on public.grade_entries
  for each row execute function public.set_updated_at();
