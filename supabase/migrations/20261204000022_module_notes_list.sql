-- Browse notes by module: everything for one module in one list. Whole-module notes first, then
-- each topic note in the module (named by its topic), then whole-subject notes. Same visibility
-- rules as list_topic_notes: your own notes, or shared notes of a subject in your university.
-- Also: a topic's notes say on which page that topic starts in a module or subject PDF.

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

-- A topic's notes also say where that topic starts in a module or subject PDF: the student's
-- own page fix, else the first page the page index tagged with the topic (else null: page 1).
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
  covers                 text,
  topic_page             integer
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
         m.covers,
         case when m.covers = 'topic' then null else coalesce(
           (select min(x) from public.plan_note_fixes f, unnest(f.pages) as x
            where f.user_id = auth.uid() and f.note_id = m.id and f.topic_id = p_topic_id),
           (select min(np.page_no) from public.note_pages np
            where np.note_id = m.id and np.topic_id = p_topic_id)
         ) end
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
