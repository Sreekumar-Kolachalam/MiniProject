-- Step 1.2: keep the module number printed in the paper ("Module – 3").
-- Step 1.3 uses it as a strong (but not trusted) hint for the unit.
alter table public.questions
  add column module_no smallint check (module_no > 0);

-- One row per sub-question per paper.
alter table public.questions
  add constraint questions_paper_q_part_key unique nulls not distinct (paper_id, q_no, part);
