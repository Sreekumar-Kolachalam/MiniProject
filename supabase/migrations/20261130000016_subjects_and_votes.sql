-- Change requests #10 (each student's own subjects) and #8 (announcement types, up/down votes).

-- ---------------------------------------------------------------------------
-- #10 Subjects: core or elective; each student keeps their own list.
-- ---------------------------------------------------------------------------
alter table public.subjects
  add column kind text not null default 'core' check (kind in ('core', 'elective')),
  add column elective_group text;  -- e.g. 'PE-1': pick one per group

create table public.student_subjects (
  user_id    uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  subject_id uuid not null references public.subjects (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, subject_id)
);
create index student_subjects_subject on public.student_subjects (subject_id);
alter table public.student_subjects enable row level security;

create policy "student_subjects: read own" on public.student_subjects
  for select to authenticated using (user_id = (select auth.uid()));
create policy "student_subjects: add own, my university only" on public.student_subjects
  for insert to authenticated
  with check (user_id = (select auth.uid()) and private.subject_in_my_university(subject_id));
create policy "student_subjects: remove own" on public.student_subjects
  for delete to authenticated using (user_id = (select auth.uid()));
revoke all on public.student_subjects from anon;
revoke update on public.student_subjects from authenticated;
grant select, insert, delete on public.student_subjects to authenticated;

-- ---------------------------------------------------------------------------
-- #8 Announcements: what kind of update it is.
-- ---------------------------------------------------------------------------
alter table public.announcements
  add column kind text not null default 'deadline'
    check (kind in ('deadline', 'test', 'cancelled', 'event', 'notice'));

-- #8 Votes: a confirmation is now an up (+1, "this is true") or down (-1, "this is false") vote.
-- Existing confirmations become upvotes. One vote per student (unique already), changeable, removable.
alter table public.confirmations
  add column value smallint not null default 1 check (value in (1, -1));

grant update (value, updated_at) on public.confirmations to authenticated;
create policy "confirmations: change own vote" on public.confirmations
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and not private.is_banned());
create policy "confirmations: remove own vote" on public.confirmations
  for delete to authenticated using (user_id = (select auth.uid()));
grant delete on public.confirmations to authenticated;

-- Trust rule (decision 0011, updated): 5 upvotes -> confirmed; at least 3 downvotes and more down
-- than up -> disputed; otherwise unverified. Official posts (reps, faculty) never change.
create or replace function private.confirmation_threshold()
returns integer language sql immutable as $$ select 5 $$;

create function private.dispute_threshold()
returns integer language sql immutable as $$ select 3 $$;

create function private.recount_announcement(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  up integer;
  down integer;
begin
  select count(*) filter (where c.value = 1), count(*) filter (where c.value = -1)
    into up, down
  from public.confirmations c
  where c.announcement_id = p_id;

  update public.announcements a
  set state = case
                when down >= private.dispute_threshold() and down > up then 'disputed'
                when up >= private.confirmation_threshold() then 'confirmed'
                else 'unverified'
              end::public.announcement_state
  where a.id = p_id and a.state <> 'official';
end;
$$;

create function private.announcement_vote_changed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.recount_announcement(coalesce(new.announcement_id, old.announcement_id));
  return null;
end;
$$;

drop trigger promote_on_confirmation on public.confirmations;
drop function private.promote_on_confirmation();
create trigger announcement_vote_changed
  after insert or update of value or delete on public.confirmations
  for each row execute function private.announcement_vote_changed();
