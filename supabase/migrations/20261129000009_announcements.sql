-- Step 3.2: announcement sources, auto-official for reps, bans and moderation.

update public.announcements set source = 'other' where source is null or source not in ('class', 'notice_board', 'group_message', 'other');
alter table public.announcements
  alter column source set default 'other',
  alter column source set not null,
  add constraint announcements_source_check check (source in ('class', 'notice_board', 'group_message', 'other'));

-- ---------------------------------------------------------------------------
-- A rep/faculty of the college posting = official straight away.
-- ---------------------------------------------------------------------------
create function private.announcement_auto_official()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (
    select 1 from public.profiles p
    where p.id = new.author_id and p.role in ('rep', 'faculty') and p.college_id = new.college_id
  ) then
    new.state := 'official';
  end if;
  return new;
end;
$$;
create trigger announcement_auto_official
  before insert on public.announcements
  for each row execute function private.announcement_auto_official();

-- ---------------------------------------------------------------------------
-- Bans
-- ---------------------------------------------------------------------------
alter table public.profiles add column banned_at timestamptz;

create function private.is_banned()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select banned_at is not null from public.profiles where id = auth.uid()), false);
$$;
grant execute on function private.is_banned() to authenticated;

drop policy "announcements: insert as self, unverified, own college" on public.announcements;
create policy "announcements: insert as self, unverified, own college" on public.announcements
  for insert to authenticated
  with check (
    author_id = (select auth.uid())
    -- 'official' here only ever comes from the auto-official trigger (reps/faculty)
    and (state = 'unverified' or (state = 'official' and private.my_role() in ('rep', 'faculty')))
    and college_id = private.current_college_id()
    and not private.is_banned()
  );

drop policy "confirmations: insert own, not on own announcement" on public.confirmations;
create policy "confirmations: insert own, not on own announcement" on public.confirmations
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and not private.is_banned()
    and exists (
      select 1 from public.announcements a
      where a.id = announcement_id and a.author_id is distinct from (select auth.uid())
    )
  );

drop policy "votes: owner only" on public.votes;
create policy "votes: owner only" on public.votes
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and not private.is_banned()
    and (target_type <> 'note' or exists (select 1 from public.notes n where n.id = target_id))
  );

drop policy "flags: insert own" on public.flags;
create policy "flags: insert own" on public.flags
  for insert to authenticated
  with check (user_id = (select auth.uid()) and not private.is_banned());

-- Admins can remove any announcement (authors already can remove their own).
create policy "announcements: admins delete" on public.announcements
  for delete to authenticated using (private.is_admin());

create function public.set_ban(p_user uuid, p_banned boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  if p_user = auth.uid() then
    raise exception 'you cannot ban yourself' using errcode = '22023';
  end if;
  update public.profiles set banned_at = case when p_banned then now() else null end where id = p_user;
end;
$$;
revoke all on function public.set_ban(uuid, boolean) from public, anon;
grant execute on function public.set_ban(uuid, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- Moderation queue: open reports grouped by what was reported.
-- ---------------------------------------------------------------------------
create function public.moderation_queue()
returns table (
  flag_id      uuid,   -- the oldest open report for this item (resolve via resolve_flag)
  target_type  public.target_type,
  target_id    uuid,
  title        text,
  owner_id     uuid,
  owner_name   text,
  owner_banned boolean,
  reports      bigint,
  reasons      text[],
  first_reported timestamptz
)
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
  with open_flags as (
    select f.* from public.flags f where f.status = 'open'
  ), items as (
    select f.target_type, f.target_id,
           (array_agg(f.id order by f.created_at))[1] as flag_id,
           count(*) as reports,
           array_agg(distinct f.reason) as reasons,
           min(f.created_at) as first_reported
    from open_flags f group by f.target_type, f.target_id
  )
  select i.flag_id, i.target_type, i.target_id,
         coalesce(n.title, a.title, q.text, p.file_path),
         coalesce(n.uploader_id, a.author_id, p.uploader_id),
         pr.name, pr.banned_at is not null,
         i.reports, i.reasons, i.first_reported
  from items i
  left join public.notes n on i.target_type = 'note' and n.id = i.target_id
  left join public.announcements a on i.target_type = 'announcement' and a.id = i.target_id
  left join public.questions q on i.target_type = 'question' and q.id = i.target_id
  left join public.papers p on i.target_type = 'paper' and p.id = i.target_id
  left join public.profiles pr on pr.id = coalesce(n.uploader_id, a.author_id, p.uploader_id)
  order by i.reports desc, i.first_reported;
end;
$$;
revoke all on function public.moderation_queue() from public, anon;
grant execute on function public.moderation_queue() to authenticated;

-- Resolving a report about an announcement as valid removes the announcement.
create or replace function public.resolve_flag(p_flag_id uuid, p_valid boolean)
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
  -- Resolve every open report about the same item at once.
  select * into v_flag from public.flags where id = p_flag_id and status = 'open';
  if v_flag.id is null then
    raise exception 'flag not found or already resolved' using errcode = '22023';
  end if;
  update public.flags
  set status = case when p_valid then 'valid' else 'rejected' end, resolved_by = auth.uid()
  where target_type = v_flag.target_type and target_id = v_flag.target_id and status = 'open';

  if p_valid and v_flag.target_type = 'note' then
    update public.notes set visibility = 'private' where id = v_flag.target_id
    returning uploader_id into v_owner;
    if v_owner is not null then
      update public.profiles set reputation = reputation - 1 where id = v_owner;
    end if;
  elsif p_valid and v_flag.target_type = 'announcement' then
    delete from public.announcements where id = v_flag.target_id returning author_id into v_owner;
    if v_owner is not null then
      update public.profiles set reputation = reputation - 1 where id = v_owner;
    end if;
  end if;
end;
$$;
