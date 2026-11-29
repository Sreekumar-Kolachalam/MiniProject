-- Job queue + paper dedupe tests. Plain SQL; rolls back at the end.
--   psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -f supabase/tests/job_queue.sql
\set ON_ERROR_STOP 1
\set QUIET 1
\pset tuples_only on
\pset format unaligned
begin;

create schema jq_test;
create function jq_test.check_eq(actual anyelement, expected anyelement, what text) returns void
language plpgsql as $$
begin
  if actual is distinct from expected then
    raise exception 'FAIL: % (expected %, got %)', what, expected, actual;
  end if;
  raise notice 'ok: %', what;
end;
$$;
grant usage on schema jq_test to authenticated;
grant execute on all functions in schema jq_test to authenticated;

delete from public.jobs;
insert into auth.users (id, email) values
  ('aaaaaaaa-0000-0000-0000-00000000000a', 'a@test.local'),
  ('bbbbbbbb-0000-0000-0000-00000000000b', 'b@test.local');

-- ---------------------------------------------------------------------------
-- register_paper: dedupe by hash
-- ---------------------------------------------------------------------------
create temp table first_reg as
  select * from public.register_paper('aaaaaaaa-0000-0000-0000-00000000000a',
    '00000000-0000-0000-0000-000000000004', 2024::smallint, 'regular',
    '00000000-0000-0000-0000-000000000004/abc.pdf', 'abc', 'shared');
create temp table second_reg as
  select * from public.register_paper('bbbbbbbb-0000-0000-0000-00000000000b',
    '00000000-0000-0000-0000-000000000004', 2024::smallint, 'regular',
    '00000000-0000-0000-0000-000000000004/abc.pdf', 'abc', 'private');

select jq_test.check_eq((select duplicate from first_reg), false, 'first upload creates a paper');
select jq_test.check_eq((select duplicate from second_reg), true, 'same file again is a duplicate');
select jq_test.check_eq((select paper_id from second_reg), (select paper_id from first_reg),
  'duplicate links to the existing paper');
select jq_test.check_eq((select count(*) from public.papers where file_hash = 'abc'), 1::bigint,
  'only one paper row for the hash');
select jq_test.check_eq((select count(*) from public.jobs where target_id = (select paper_id from first_reg)),
  1::bigint, 'only one ingest job for the hash');
select jq_test.check_eq((select count(*) from public.paper_uploads where paper_id = (select paper_id from first_reg)),
  2::bigint, 'both uploaders are linked to the paper');
select jq_test.check_eq((select status::text from first_reg), 'queued', 'new paper starts queued');

-- User B (duplicate uploader) can read the paper even though A uploaded it.
select set_config('role', 'authenticated', true),
       set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-0000-0000-00000000000b","role":"authenticated"}', true);
select jq_test.check_eq((select count(*) from public.papers where file_hash = 'abc'), 1::bigint,
  'duplicate uploader can read the linked paper');
-- Storage: uploads only into papers/<real subject id>/...
insert into storage.objects (bucket_id, name, owner_id)
values ('papers', '00000000-0000-0000-0000-000000000004/' || repeat('a', 64) || '.pdf',
        'bbbbbbbb-0000-0000-0000-00000000000b');
select jq_test.check_eq(1, 1, 'student can upload into a real subject folder');
do $$
begin
  insert into storage.objects (bucket_id, name, owner_id)
  values ('papers', '11111111-1111-1111-1111-111111111111/x.pdf', 'bbbbbbbb-0000-0000-0000-00000000000b');
  raise exception 'FAIL: upload into an unknown subject folder was allowed';
exception when insufficient_privilege then
  raise notice 'ok: upload into an unknown subject folder is refused';
end;
$$;
do $$
begin
  insert into storage.objects (bucket_id, name, owner_id)
  values ('avatars', '00000000-0000-0000-0000-000000000004/x.pdf', 'bbbbbbbb-0000-0000-0000-00000000000b');
  raise exception 'FAIL: upload into another bucket was allowed';
exception when insufficient_privilege or foreign_key_violation then
  raise notice 'ok: upload into another bucket is refused';
end;
$$;
select jq_test.check_eq((select count(*) from storage.objects where bucket_id = 'papers'), 0::bigint,
  'students cannot list or read files in the papers bucket');

do $$
begin
  perform public.claim_job('sneaky');
  raise exception 'FAIL: a normal user could call claim_job';
exception when insufficient_privilege then
  raise notice 'ok: normal users cannot call claim_job';
end;
$$;
reset role;

-- ---------------------------------------------------------------------------
-- claim / finish / fail
-- ---------------------------------------------------------------------------
insert into public.jobs (id, type, created_at) values
  ('00000000-0000-0000-0000-0000000000b1', 'test', now() - interval '2 min'),
  ('00000000-0000-0000-0000-0000000000b2', 'test', now() - interval '1 min');
update public.jobs set created_at = now() - interval '3 min'
  where target_id = (select paper_id from first_reg);

create temp table c1 as select * from public.claim_job('w1');
select jq_test.check_eq((select type from c1), 'ingest_paper', 'oldest job is claimed first');
select jq_test.check_eq((select status::text from c1), 'running', 'claimed job is running');
select jq_test.check_eq((select attempts from c1), 1, 'claim counts an attempt');
select jq_test.check_eq((select locked_by from c1), 'w1', 'claim records the worker');

create temp table c2 as select * from public.claim_job('w2');
select jq_test.check_eq((select id from c2), '00000000-0000-0000-0000-0000000000b1'::uuid,
  'second claim gets a different job');

select public.finish_job((select id from c1));
select jq_test.check_eq((select status::text from public.jobs where id = (select id from c1)), 'done',
  'finish_job marks done');

-- Retries: fail -> queued with a delay, until max_attempts, then failed.
select jq_test.check_eq(public.fail_job((select id from c2), 'boom 1')::text, 'queued',
  'first failure is retried');
select jq_test.check_eq((select run_after > now() from public.jobs where id = (select id from c2)), true,
  'retry waits before running again');
select jq_test.check_eq((select error from public.jobs where id = (select id from c2)), 'boom 1',
  'error is recorded');
update public.jobs set run_after = now() - interval '1 s' where id = (select id from c2);
select jq_test.check_eq((select count(*) from public.claim_job('w1') where id = '00000000-0000-0000-0000-0000000000b1'), 1::bigint,
  'retried job can be claimed again');
select public.fail_job('00000000-0000-0000-0000-0000000000b1', 'boom 2');
update public.jobs set run_after = now() - interval '1 s' where id = '00000000-0000-0000-0000-0000000000b1';
select count(*) from public.claim_job('w1');
select jq_test.check_eq(public.fail_job('00000000-0000-0000-0000-0000000000b1', 'boom 3')::text, 'failed',
  'third failure gives up (max 3 attempts)');
select jq_test.check_eq((select attempts from public.jobs where id = '00000000-0000-0000-0000-0000000000b1'), 3,
  'three attempts recorded');

-- Stale lock: a running job whose worker died is put back in the queue.
create temp table c3 as select * from public.claim_job('w-dies');
select jq_test.check_eq((select id from c3), '00000000-0000-0000-0000-0000000000b2'::uuid, 'last job claimed');
update public.jobs set locked_at = now() - interval '1 hour' where id = (select id from c3);
create temp table c4 as select * from public.claim_job('w-new');
select jq_test.check_eq((select id from c4), (select id from c3), 'stale job is reclaimed by another worker');
select jq_test.check_eq((select attempts from c4), 2, 'reclaim counts another attempt');

select jq_test.check_eq((select count(*) from public.claim_job('w1')), 0::bigint, 'empty queue returns nothing');

\echo 'All job queue checks passed.'
rollback;
