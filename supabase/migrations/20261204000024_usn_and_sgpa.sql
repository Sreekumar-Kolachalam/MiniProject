-- Change request #20: at sign-up a student may give their USN and last semester's SGPA.
-- The USN is personal data: its own table with owner-only RLS (profiles are readable by everyone
-- at the same college, so it can't go there). It is never sent to an LLM.

create table public.student_usns (
  user_id    uuid primary key default auth.uid() references public.profiles (id) on delete cascade,
  usn        text not null check (usn ~ '^[1-4][A-Z]{2}[0-9]{2}[A-Z]{2,3}[0-9]{3}$'),
  updated_at timestamptz not null default now()
);
create index student_usns_usn_idx on public.student_usns (usn);
alter table public.student_usns enable row level security;
create policy "student_usns: own" on public.student_usns
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
revoke all on public.student_usns from anon;

create trigger rate_limit before insert on public.student_usns
  for each row execute function private.rate_limit_insert('USNs', '20', '1 day');
create trigger set_updated_at before update on public.student_usns
  for each row execute function public.set_updated_at();

-- The SGPA typed at sign-up has no credits yet; the Grades page asks for them, and the CGPA
-- counts a semester only once it has credits.
alter table public.past_semesters alter column credits drop not null;
