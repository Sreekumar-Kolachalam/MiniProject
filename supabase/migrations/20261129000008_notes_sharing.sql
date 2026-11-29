-- Step 3.1: notes sharing, votes, reputation and reports.

-- ---------------------------------------------------------------------------
-- Notes columns
-- ---------------------------------------------------------------------------
alter table public.notes
  add column topic_id      uuid references public.syllabus_topics (id) on delete set null,
  add column file_hash     text unique,
  add column content_text  text,
  add column status        text not null default 'queued'
    check (status in ('queued', 'processing', 'done', 'failed'));
create index notes_topic_id_idx on public.notes (topic_id);

-- Notes are registered by the AI service (type check + dedupe), never inserted directly.
drop policy "notes: insert own" on public.notes;
revoke insert on public.notes from authenticated;
revoke update on public.notes from authenticated;
grant update (title, unit_id, topic_id, visibility) on public.notes to authenticated;

-- ---------------------------------------------------------------------------
-- Private storage bucket for note files
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('notes', 'notes', false, 15728640, array['application/pdf', 'image/jpeg', 'image/png'])
on conflict (id) do nothing;

create policy "notes bucket: upload into a real subject folder" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'notes'
    and exists (
      select 1 from public.subjects s where s.id::text = (storage.foldername(objects.name))[1]
    )
  );

-- You may download a note's file exactly when you may read the note (notes RLS applies here).
create policy "notes bucket: read files of readable notes" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'notes'
    and exists (select 1 from public.notes n where n.file_path = objects.name)
  );

-- ---------------------------------------------------------------------------
-- Votes on notes: score + reputation kept by a trigger
-- ---------------------------------------------------------------------------
create function private.note_vote_changed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_note uuid := coalesce(new.target_id, old.target_id);
  v_owner uuid;
  v_up_delta integer;
begin
  if coalesce(new.target_type, old.target_type) <> 'note' then
    return coalesce(new, old);
  end if;
  select uploader_id into v_owner from public.notes where id = v_note;

  if tg_op = 'INSERT' and v_owner = new.user_id then
    raise exception 'you cannot vote on your own note' using errcode = '42501';
  end if;

  update public.notes n
  set upvotes = coalesce((
    select sum(v.value) from public.votes v
    where v.target_type = 'note' and v.target_id = v_note
  ), 0)
  where n.id = v_note;

  -- +2 reputation per upvote; taken back when an upvote is removed or flipped.
  v_up_delta := (case when tg_op <> 'DELETE' and new.value = 1 then 1 else 0 end)
              - (case when tg_op <> 'INSERT' and old.value = 1 then 1 else 0 end);
  if v_owner is not null and v_up_delta <> 0 then
    update public.profiles set reputation = reputation + 2 * v_up_delta where id = v_owner;
  end if;
  return coalesce(new, old);
end;
$$;

create trigger note_vote_changed
  after insert or update or delete on public.votes
  for each row execute function private.note_vote_changed();

-- Votes only on notes you can see.
drop policy "votes: owner only" on public.votes;
create policy "votes: owner only" on public.votes
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and (target_type <> 'note' or exists (select 1 from public.notes n where n.id = target_id))
  );

-- ---------------------------------------------------------------------------
-- Reports (flags) resolved by admins
-- ---------------------------------------------------------------------------
alter table public.flags
  add column status text not null default 'open' check (status in ('open', 'valid', 'rejected')),
  add column resolved_by uuid references public.profiles (id) on delete set null;
revoke update on public.flags from authenticated;

create policy "flags: admins read all" on public.flags
  for select to authenticated using (private.is_admin());

create function public.resolve_flag(p_flag_id uuid, p_valid boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_flag public.flags;
  v_owner uuid;
begin
  if not private.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  update public.flags
  set status = case when p_valid then 'valid' else 'rejected' end, resolved_by = auth.uid()
  where id = p_flag_id and status = 'open'
  returning * into v_flag;
  if v_flag.id is null then
    raise exception 'flag not found or already resolved' using errcode = '22023';
  end if;
  if p_valid and v_flag.target_type = 'note' then
    update public.notes set visibility = 'private' where id = v_flag.target_id
    returning uploader_id into v_owner;  -- taken down: only the uploader sees it now
    if v_owner is not null then
      update public.profiles set reputation = reputation - 1 where id = v_owner;
    end if;
  end if;
end;
$$;
revoke all on function public.resolve_flag(uuid, boolean) from public, anon;
grant execute on function public.resolve_flag(uuid, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- Notes for a topic, best first, with the contributor (visibility rule applied)
-- ---------------------------------------------------------------------------
create function public.list_topic_notes(p_topic_id uuid)
returns table (
  id                   uuid,
  title                text,
  file_path            text,
  visibility           public.visibility,
  score                integer,
  my_vote              smallint,
  is_mine              boolean,
  contributor          text,
  contributor_reputation integer,
  created_at           timestamptz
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
         coalesce(p.name, 'Former student'), coalesce(p.reputation, 0), n.created_at
  from public.notes n
  left join public.profiles p on p.id = n.uploader_id
  where n.topic_id = p_topic_id
    and n.status = 'done'
    and (
      n.uploader_id = auth.uid()
      or (n.visibility = 'shared' and private.subject_in_my_university(n.subject_id))
    )
  order by n.upvotes desc, n.created_at desc;
$$;
revoke all on function public.list_topic_notes(uuid) from public, anon;
grant execute on function public.list_topic_notes(uuid) to authenticated;

-- Service-role registration with dedupe (like register_paper).
create function public.register_note(
  p_uploader uuid, p_subject_id uuid, p_unit_id uuid, p_topic_id uuid,
  p_title text, p_file_path text, p_file_hash text, p_visibility public.visibility
)
returns table (note_id uuid, duplicate boolean)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  insert into public.notes
    (subject_id, unit_id, topic_id, uploader_id, file_path, file_hash, title, visibility)
  values
    (p_subject_id, p_unit_id, p_topic_id, p_uploader, p_file_path, p_file_hash, p_title, p_visibility)
  on conflict (file_hash) do nothing
  returning id into v_id;
  if v_id is not null then
    insert into public.jobs (type, target_id) values ('ingest_note', v_id);
    note_id := v_id; duplicate := false;
  else
    select n.id into note_id from public.notes n where n.file_hash = p_file_hash;
    duplicate := true;
  end if;
  return next;
end;
$$;
revoke all on function public.register_note(uuid, uuid, uuid, uuid, text, text, text, public.visibility) from public, anon, authenticated;
grant execute on function public.register_note(uuid, uuid, uuid, uuid, text, text, text, public.visibility) to service_role;
