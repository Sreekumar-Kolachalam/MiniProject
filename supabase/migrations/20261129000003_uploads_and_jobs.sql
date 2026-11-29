-- Step 1.1: paper uploads, dedupe and the background job queue.

-- ---------------------------------------------------------------------------
-- Papers: why a paper is in 'review'/'failed', and allowed exam types
-- ---------------------------------------------------------------------------
alter table public.papers
  add column status_reason text,
  add constraint papers_exam_type_check check (exam_type in ('regular', 'makeup', 'model'));

-- Who uploaded which paper. A duplicate upload adds a row here instead of a
-- second paper, so the user still sees "their" upload.
create table public.paper_uploads (
  id          uuid primary key default gen_random_uuid(),
  paper_id    uuid not null references public.papers (id) on delete cascade,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (paper_id, user_id)
);
create index paper_uploads_user_id_idx on public.paper_uploads (user_id);
create trigger set_updated_at before update on public.paper_uploads
  for each row execute function public.set_updated_at();

alter table public.paper_uploads enable row level security;
create policy "paper_uploads: read own" on public.paper_uploads
  for select to authenticated using (user_id = (select auth.uid()));
revoke insert, update, delete on public.paper_uploads from authenticated;
revoke all on public.paper_uploads from anon;

-- Users who uploaded an identical file may read that paper too.
drop policy "papers: read shared in my university or own" on public.papers;
create policy "papers: read shared in my university, own, or uploaded by me" on public.papers
  for select to authenticated
  using (
    uploader_id = (select auth.uid())
    or (visibility = 'shared' and private.subject_in_my_university(subject_id))
    or exists (
      select 1 from public.paper_uploads pu
      where pu.paper_id = papers.id and pu.user_id = (select auth.uid())
    )
  );

-- ---------------------------------------------------------------------------
-- Job queue columns
-- ---------------------------------------------------------------------------
alter table public.jobs
  add column run_after     timestamptz not null default now(),
  add column locked_at     timestamptz,
  add column locked_by     text,
  add column max_attempts  integer not null default 3 check (max_attempts > 0);

drop index public.jobs_status_created_idx;
create index jobs_ready_idx on public.jobs (run_after, created_at) where status = 'queued';
create index jobs_target_idx on public.jobs (target_id);

-- ---------------------------------------------------------------------------
-- Private storage bucket for original papers (PDF/JPG/PNG, max 15 MB)
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('papers', 'papers', false, 15728640,
        array['application/pdf', 'image/jpeg', 'image/png'])
on conflict (id) do nothing;

-- Logged-in users may upload to papers/<subject_id>/<file>. Nobody reads or
-- changes files through the API except the service role (AI service).
create policy "papers bucket: upload into a real subject folder" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'papers'
    and exists (
      select 1 from public.subjects s
      where s.id::text = (storage.foldername(objects.name))[1]
    )
  );

-- ---------------------------------------------------------------------------
-- Service-role functions (called by the AI service and the worker)
-- ---------------------------------------------------------------------------

-- Register an uploaded file. Same hash -> link the user to the existing paper.
-- Otherwise create the paper (queued) and an ingest_paper job, atomically.
create function public.register_paper(
  p_uploader    uuid,
  p_subject_id  uuid,
  p_year        smallint,
  p_exam_type   text,
  p_file_path   text,
  p_file_hash   text,
  p_visibility  public.visibility
)
returns table (paper_id uuid, status public.paper_status, duplicate boolean)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  insert into public.papers
    (subject_id, year, exam_type, file_path, file_hash, uploader_id, visibility)
  values
    (p_subject_id, p_year, p_exam_type, p_file_path, p_file_hash, p_uploader, p_visibility)
  on conflict (file_hash) do nothing
  returning id into v_id;

  if v_id is not null then
    insert into public.jobs (type, target_id) values ('ingest_paper', v_id);
    duplicate := false;
  else
    select p.id into v_id from public.papers p where p.file_hash = p_file_hash;
    duplicate := true;
  end if;

  insert into public.paper_uploads (paper_id, user_id)
  values (v_id, p_uploader)
  on conflict do nothing;

  paper_id := v_id;
  select p.status into status from public.papers p where p.id = v_id;
  return next;
end;
$$;

-- Take the next ready job. SKIP LOCKED means two workers never get the same
-- job. Jobs stuck in 'running' longer than p_stale are put back first.
create function public.claim_job(p_worker text, p_stale interval default interval '10 minutes')
returns setof public.jobs
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.jobs j
  set status = case when j.attempts >= j.max_attempts then 'failed'::public.job_status
                    else 'queued'::public.job_status end,
      error = 'worker stopped responding (lock expired)',
      locked_at = null,
      locked_by = null
  where j.status = 'running' and j.locked_at < now() - p_stale;

  return query
  update public.jobs j
  set status = 'running',
      locked_at = now(),
      locked_by = p_worker,
      attempts = j.attempts + 1
  where j.id = (
    select q.id from public.jobs q
    where q.status = 'queued' and q.run_after <= now()
    order by q.run_after, q.created_at
    for update skip locked
    limit 1
  )
  returning j.*;
end;
$$;

create function public.finish_job(p_job_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.jobs
  set status = 'done', error = null, locked_at = null, locked_by = null
  where id = p_job_id;
$$;

-- Record an error. Retry later (10 s x attempts) until max_attempts, then 'failed'.
-- Returns the job's new status.
create function public.fail_job(p_job_id uuid, p_error text)
returns public.job_status
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status public.job_status;
begin
  update public.jobs j
  set status = case when j.attempts >= j.max_attempts then 'failed'::public.job_status
                    else 'queued'::public.job_status end,
      run_after = now() + make_interval(secs => 10 * j.attempts),
      error = left(p_error, 2000),
      locked_at = null,
      locked_by = null
  where j.id = p_job_id
  returning j.status into v_status;
  return v_status;
end;
$$;

revoke all on function public.register_paper(uuid, uuid, smallint, text, text, text, public.visibility) from public, anon, authenticated;
revoke all on function public.claim_job(text, interval) from public, anon, authenticated;
revoke all on function public.finish_job(uuid) from public, anon, authenticated;
revoke all on function public.fail_job(uuid, text) from public, anon, authenticated;
grant execute on function public.register_paper(uuid, uuid, smallint, text, text, text, public.visibility) to service_role;
grant execute on function public.claim_job(text, interval) to service_role;
grant execute on function public.finish_job(uuid) to service_role;
grant execute on function public.fail_job(uuid, text) to service_role;
