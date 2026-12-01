-- Change requests #11/#12: students' own AI keys are encrypted and unreadable; Ask the college
-- uses unconfirmed (not disputed) announcements, marked.
--   psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -f supabase/tests/own_keys.sql
\set ON_ERROR_STOP 1
\set QUIET 1
\pset tuples_only on
\pset format unaligned
begin;

create schema ok_t;
create function ok_t.check_eq(actual anyelement, expected anyelement, what text) returns void
language plpgsql as $$
begin
  if actual is distinct from expected then
    raise exception 'FAIL: % (expected %, got %)', what, expected, actual;
  end if;
  raise notice 'ok: %', what;
end;
$$;
create function ok_t.login(p_user uuid) returns void language sql as $$
  select set_config('role', 'authenticated', true),
         set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
$$;
grant usage on schema ok_t to authenticated, service_role;
grant execute on all functions in schema ok_t to authenticated, service_role;

insert into auth.users (id, email) values
  ('aaaaaaaa-0000-0000-0000-00000000000a', 'a@t'), ('bbbbbbbb-0000-0000-0000-00000000000b', 'b@t');
update public.profiles set college_id = '00000000-0000-0000-0000-000000000002';

-- The AI service (service role) saves A's key after testing it.
set local role service_role;
select public.save_llm_key('aaaaaaaa-0000-0000-0000-00000000000a', 'openai', 'gpt-4o-mini', 'sk-test-SECRET-1234', '1234');
select ok_t.check_eq((select api_key from public.get_llm_key('aaaaaaaa-0000-0000-0000-00000000000a')), 'sk-test-SECRET-1234', 'the AI service can read the key back for a request');
reset role;
select ok_t.check_eq((select count(*) from vault.secrets s join public.llm_settings l on l.secret_id = s.id
  where l.user_id = 'aaaaaaaa-0000-0000-0000-00000000000a' and s.secret <> 'sk-test-SECRET-1234'), 1::bigint,
  'the key is stored encrypted in Vault, not as plain text');

-- A sees what they chose, never the key.
select ok_t.login('aaaaaaaa-0000-0000-0000-00000000000a');
select ok_t.check_eq((select provider || '/' || model || '/' || key_hint || '/' || mode from public.llm_settings), 'openai/gpt-4o-mini/1234/own_key', 'a student sees provider, model, last 4 characters and mode');
do $$ begin
  perform secret_id from public.llm_settings;
  raise exception 'FAIL: student read secret_id';
exception when insufficient_privilege then raise notice 'ok: students cannot even see where the key is stored';
end; $$;
do $$ begin
  perform * from public.get_llm_key('aaaaaaaa-0000-0000-0000-00000000000a');
  raise exception 'FAIL: student called get_llm_key';
exception when insufficient_privilege then raise notice 'ok: students cannot read keys, not even their own';
end; $$;
do $$ begin
  perform public.save_llm_key('aaaaaaaa-0000-0000-0000-00000000000a', 'openai', 'x', 'k', 'k');
  raise exception 'FAIL: student called save_llm_key';
exception when insufficient_privilege then raise notice 'ok: keys are saved only after the AI service tests them';
end; $$;
do $$ begin
  perform count(*) from vault.decrypted_secrets;
  raise exception 'FAIL: student read the vault';
exception when insufficient_privilege then raise notice 'ok: students cannot read the vault';
end; $$;
-- (Since #15 a student may create their OWN row for standard / built-in AI; adaptive.sql tests
-- that. Creating one for someone else, or one that claims a key, is still refused.)
do $$ begin
  insert into public.llm_settings (user_id, mode) values ('bbbbbbbb-0000-0000-0000-00000000000b', 'standard');
  raise exception 'FAIL: student inserted settings for someone else';
exception when insufficient_privilege then raise notice 'ok: students cannot create settings rows for others';
end; $$;
update public.llm_settings set mode = 'standard', updated_at = now();
select ok_t.check_eq((select mode from public.llm_settings), 'standard', 'a student can switch back to standard');
update public.llm_settings set mode = 'own_key', updated_at = now();
select ok_t.check_eq((select mode from public.llm_settings), 'own_key', 'and back to their saved key');
reset role;

-- B sees nothing of A's.
select ok_t.login('bbbbbbbb-0000-0000-0000-00000000000b');
select ok_t.check_eq((select count(*) from public.llm_settings), 0::bigint, 'another student sees nothing');
create temp table changed as select 0::bigint as n;
grant all on changed to authenticated;
with c as (update public.llm_settings set mode = 'standard' returning 1) update changed set n = (select count(*) from c);
select ok_t.check_eq((select n from changed), 0::bigint, 'another student cannot change it');
reset role;

-- Own-key mode needs a key.
do $$ begin
  insert into public.llm_settings (user_id, mode) values ('bbbbbbbb-0000-0000-0000-00000000000b', 'own_key');
  raise exception 'FAIL: own_key without a key';
exception when check_violation then raise notice 'ok: own-key mode needs a saved key';
end; $$;

-- Deleting the key removes it from the vault.
create temp table sid as select secret_id from public.llm_settings where user_id = 'aaaaaaaa-0000-0000-0000-00000000000a';
set local role service_role;
select public.delete_llm_key('aaaaaaaa-0000-0000-0000-00000000000a');
reset role;
select ok_t.check_eq((select count(*) from vault.secrets where id = (select secret_id from sid)), 0::bigint, 'removing the key deletes it from the vault');
select ok_t.check_eq((select mode from public.llm_settings where user_id = 'aaaaaaaa-0000-0000-0000-00000000000a'), 'standard', 'and switches back to standard');

-- Deleting the account removes the key too.
set local role service_role;
select public.save_llm_key('bbbbbbbb-0000-0000-0000-00000000000b', 'anthropic', 'claude-opus-5-5', 'sk-ant-test-9999', '9999');
reset role;
create temp table sid_b as select secret_id from public.llm_settings where user_id = 'bbbbbbbb-0000-0000-0000-00000000000b';
delete from auth.users where id = 'bbbbbbbb-0000-0000-0000-00000000000b';
select ok_t.check_eq((select count(*) from vault.secrets where id = (select secret_id from sid_b)), 0::bigint, 'deleting the account deletes the key');

-- #12: unconfirmed announcements are searchable and marked; disputed ones are not.
delete from public.announcements;
insert into public.announcements (college_id, title, body, state, kind, author_id) values
  ('00000000-0000-0000-0000-000000000002', 'Library open late this week', 'The library is open till 10 pm.', 'unverified', 'notice', 'aaaaaaaa-0000-0000-0000-00000000000a'),
  ('00000000-0000-0000-0000-000000000002', 'Library closed all week', 'Fake library news.', 'disputed', 'notice', 'aaaaaaaa-0000-0000-0000-00000000000a');
select ok_t.login('aaaaaaaa-0000-0000-0000-00000000000a');
select ok_t.check_eq(
  (select string_agg(title || ':' || coalesce(trust, '-'), ', ') from public.kb_search('00000000-0000-0000-0000-000000000002', 'library open') where kind = 'announcement'),
  'Library open late this week:unverified', 'unconfirmed posts are found and marked; disputed ones never');
reset role;

\echo 'All own-key checks passed.'
rollback;
