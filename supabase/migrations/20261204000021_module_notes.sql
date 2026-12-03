-- Notes for a whole module or the whole subject: uploads no longer need a topic (a note with a
-- unit but no topic covers that module; one with neither covers the whole subject). A topic's
-- notes list now also shows the notes covering its module and its subject, after its own.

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
  by_teacher             boolean,
  covers                 text
)
language sql
stable
security definer
set search_path = ''
as $$
  with t as (
    select st.id, st.unit_id, u.subject_id
    from public.syllabus_topics st
    join public.syllabus_units u on u.id = st.unit_id
    where st.id = p_topic_id
  ),
  matched as (
    select n.*,
           case when n.topic_id is not null then 'topic'
                when n.unit_id is not null then 'module'
                else 'subject' end as covers
    from public.notes n, t
    where n.subject_id = t.subject_id
      and (
        n.topic_id = t.id
        or (n.topic_id is null and n.unit_id = t.unit_id)
        or (n.topic_id is null and n.unit_id is null)
      )
  )
  select m.id, m.title, m.file_path, m.visibility, m.upvotes,
         (select v.value from public.votes v
          where v.target_type = 'note' and v.target_id = m.id and v.user_id = auth.uid()),
         m.uploader_id = auth.uid(),
         coalesce(p.name, 'Former student'), coalesce(p.reputation, 0), m.created_at, m.by_teacher,
         m.covers
  from matched m
  left join public.profiles p on p.id = m.uploader_id
  where m.status = 'done'
    and (
      m.uploader_id = auth.uid()
      or (m.visibility = 'shared' and private.subject_in_my_university(m.subject_id))
    )
  order by case m.covers when 'topic' then 0 when 'module' then 1 else 2 end,
           m.by_teacher desc, m.upvotes desc, m.created_at desc;
$$;
revoke all on function public.list_topic_notes(uuid) from public, anon;
grant execute on function public.list_topic_notes(uuid) to authenticated;
