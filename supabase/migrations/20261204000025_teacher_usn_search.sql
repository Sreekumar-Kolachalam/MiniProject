-- Change request #21: a teacher can find a student by USN. Only students at the teacher's own
-- college who switched on "Share my progress" (#16) can be found: the same rule that lets a
-- teacher read their check-ins. Anyone else's USN stays unreadable, so guessing finds nothing.

create policy "student_usns: teachers read students who share progress" on public.student_usns
  for select to authenticated using (private.shares_progress_with_me(user_id));
