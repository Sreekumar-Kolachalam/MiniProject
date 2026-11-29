-- Step 2.1: cached topic-level analysis per subject.

-- Which syllabus scheme a paper was set under (null = the subject's own scheme).
alter table public.papers add column scheme_year smallint;

create table public.subject_analysis (
  id           uuid primary key default gen_random_uuid(),
  subject_id   uuid not null unique references public.subjects (id) on delete cascade,
  computed_at  timestamptz not null default now(),
  basis        jsonb not null default '{}',
  result       jsonb not null default '{}',
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create trigger set_updated_at before update on public.subject_analysis
  for each row execute function public.set_updated_at();

alter table public.subject_analysis enable row level security;
-- Built only from shared papers, so anyone at the subject's university may read it.
create policy "subject_analysis: read in my university" on public.subject_analysis
  for select to authenticated
  using (private.subject_in_my_university(subject_id));
revoke insert, update, delete on public.subject_analysis from authenticated;
revoke all on public.subject_analysis from anon;

-- Add a job unless an identical one is already waiting (avoids piles of re-analysis jobs).
create function public.enqueue_job(p_type text, p_target uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  select id into v_id from public.jobs
  where type = p_type and target_id = p_target and status = 'queued'
  limit 1;
  if v_id is null then
    insert into public.jobs (type, target_id) values (p_type, p_target) returning id into v_id;
  end if;
  return v_id;
end;
$$;
revoke all on function public.enqueue_job(text, uuid) from public, anon, authenticated;
grant execute on function public.enqueue_job(text, uuid) to service_role;
