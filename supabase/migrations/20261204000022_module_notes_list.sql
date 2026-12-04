-- Browse notes by module: everything for one module in one list. Whole-module notes first, then
-- each topic note in the module (named by its topic), then whole-subject notes. Same visibility
-- rules as list_topic_notes: your own notes, or shared notes of a subject in your university.

create function public.list_module_notes(p_unit_id uuid)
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
  covers                 text,
  topic_name             text
)
language sql
stable
security definer
set search_path = ''
as $$
  with u as (
    select su.id, su.subject_id from public.syllabus_units su where su.id = p_unit_id
  ),
  matched as (
    select n.*, st.name as topic_name,
           case when n.topic_id is not null then 'topic'
                when n.unit_id is not null then 'module'
                else 'subject' end as covers
    from public.notes n
    join u on n.subject_id = u.subject_id
    left join public.syllabus_topics st on st.id = n.topic_id
    where (n.topic_id is not null and st.unit_id = u.id)
       or (n.topic_id is null and n.unit_id = u.id)
       or (n.topic_id is null and n.unit_id is null)
  )
  select m.id, m.title, m.file_path, m.visibility, m.upvotes,
         (select v.value from public.votes v
          where v.target_type = 'note' and v.target_id = m.id and v.user_id = auth.uid()),
         m.uploader_id = auth.uid(),
         coalesce(p.name, 'Former student'), coalesce(p.reputation, 0), m.created_at, m.by_teacher,
         m.covers, m.topic_name
  from matched m
  left join public.profiles p on p.id = m.uploader_id
  where m.status = 'done'
    and (
      m.uploader_id = auth.uid()
      or (m.visibility = 'shared' and private.subject_in_my_university(m.subject_id))
    )
  order by case m.covers when 'module' then 0 when 'topic' then 1 else 2 end,
           m.by_teacher desc, m.upvotes desc, m.created_at desc;
$$;
revoke all on function public.list_module_notes(uuid) from public, anon;
grant execute on function public.list_module_notes(uuid) to authenticated;
