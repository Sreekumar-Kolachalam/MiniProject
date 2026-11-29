-- Step 1.3: topic tagging review queue.

alter table public.questions
  add column needs_review boolean not null default false;
create index questions_needs_review_idx on public.questions (paper_id) where needs_review;

-- Admins: untagged / low-confidence questions, newest papers first.
create function public.review_queue(p_limit integer default 100)
returns table (
  question_id     uuid,
  text            text,
  q_no            text,
  part            text,
  marks           numeric,
  module_no       smallint,
  paper_year      smallint,
  exam_type       text,
  subject_id      uuid,
  subject_code    text,
  unit_id         uuid,
  topic_id        uuid,
  tag_method      text,
  tag_confidence  real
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
  select q.id, q.text, q.q_no, q.part, q.marks, q.module_no, p.year, p.exam_type,
         s.id, s.code, q.unit_id, q.topic_id, q.tag_method, q.tag_confidence
  from public.questions q
  join public.papers p on p.id = q.paper_id
  join public.subjects s on s.id = p.subject_id
  where q.needs_review or q.topic_id is null
  order by p.created_at desc, q.q_no, q.part
  limit least(greatest(p_limit, 1), 500);
end;
$$;

-- Admins: set a question's topic; optionally teach the tagger a new keyword for it.
create function public.fix_question_tag(
  p_question_id uuid,
  p_topic_id uuid,
  p_keyword text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_unit uuid;
  v_keyword text := lower(btrim(coalesce(p_keyword, '')));
begin
  if not private.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;

  -- The topic must belong to the question's own subject.
  select t.unit_id into v_unit
  from public.syllabus_topics t
  join public.syllabus_units u on u.id = t.unit_id
  join public.papers p on p.subject_id = u.subject_id
  join public.questions q on q.paper_id = p.id
  where t.id = p_topic_id and q.id = p_question_id;
  if v_unit is null then
    raise exception 'topic does not belong to this question''s subject' using errcode = '22023';
  end if;

  update public.questions
  set topic_id = p_topic_id, unit_id = v_unit, tag_method = 'manual',
      tag_confidence = 1, needs_review = false
  where id = p_question_id;

  if v_keyword <> '' then
    update public.syllabus_topics
    set keywords = array_append(keywords, v_keyword)
    where id = p_topic_id and not (v_keyword = any (keywords));
  end if;
end;
$$;

revoke all on function public.review_queue(integer) from public, anon;
revoke all on function public.fix_question_tag(uuid, uuid, text) from public, anon;
grant execute on function public.review_queue(integer) to authenticated;
grant execute on function public.fix_question_tag(uuid, uuid, text) to authenticated;
