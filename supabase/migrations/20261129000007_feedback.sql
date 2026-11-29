-- Step 2.5: in-app feedback.
create table public.feedback (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid default auth.uid() references public.profiles (id) on delete set null,
  page        text,
  message     text not null check (char_length(message) between 1 and 2000),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create trigger set_updated_at before update on public.feedback
  for each row execute function public.set_updated_at();

alter table public.feedback enable row level security;
create policy "feedback: insert own" on public.feedback
  for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy "feedback: admins read" on public.feedback
  for select to authenticated
  using (private.is_admin());
revoke update, delete on public.feedback from authenticated;
revoke all on public.feedback from anon;
