-- Change request #19: the subject pack. Every note of a subject the student may read, with its
-- module, in one list (the web groups it Module 1-5, then whole-subject notes). Same visibility
-- rules as list_topic_notes: your own notes, or shared notes of a subject in your university.

create function public.list_subject_notes(p_subject_id uuid)
returns table (
  id          uuid,
  title       text,
  file_path   text,
  score       integer,
  is_mine     boolean,
  contributor text,
  created_at  timestamptz,
  by_teacher  boolean,
  covers      text,
  unit_no     smallint,
  topic_name  text
)
language sql
stable
security definer
set search_path = ''
as $$
  select n.id, n.title, n.file_path, n.upvotes,
         n.uploader_id = auth.uid(),
         coalesce(p.name, 'Former student'), n.created_at, n.by_teacher,
         case when n.topic_id is not null then 'topic'
              when n.unit_id is not null then 'module'
              else 'subject' end,
         coalesce(tu.unit_no, u.unit_no)::smallint,
         st.name
  from public.notes n
  left join public.syllabus_topics st on st.id = n.topic_id
  left join public.syllabus_units tu on tu.id = st.unit_id
  left join public.syllabus_units u on u.id = n.unit_id
  left join public.profiles p on p.id = n.uploader_id
  where n.subject_id = p_subject_id
    and n.status = 'done'
    and (
      n.uploader_id = auth.uid()
      or (n.visibility = 'shared' and private.subject_in_my_university(n.subject_id))
    )
  order by coalesce(tu.unit_no, u.unit_no) nulls last,
           (n.topic_id is not null), n.by_teacher desc, n.upvotes desc, n.created_at desc;
$$;
revoke all on function public.list_subject_notes(uuid) from public, anon;
grant execute on function public.list_subject_notes(uuid) to authenticated;
