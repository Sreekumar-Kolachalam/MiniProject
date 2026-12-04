# 0020: USN and previous SGPA at sign-up (change request #20)

**Decision.** A student may give their USN and last semester's SGPA at sign-up; both are optional.

- **USN** lives in its own table, `student_usns`, with owner-only RLS. It does not go on
  `profiles`, because everyone at the same college can read that table. It must match the VTU
  format (`1RY22CS045`) and is stored in capitals. It is not unique: one student typing another
  student's USN must not lock the real owner out. It is never sent to the AI service or an LLM.
  Teachers see it only for students at their college who share their progress (#21, migration 25).
- **Previous SGPA** is saved to `past_semesters` (semester − 1), the same table the Grades page
  uses for the CGPA. Its credits may be empty until the student adds them on the Grades page,
  and the CGPA counts a semester only once it has credits.
- **Plan** (formula, no AI): time per topic × (1 + (7.5 − SGPA) × 0.05), kept between 0.9 and
  1.2, using the latest earlier semester's SGPA. Below 6, topics with no check-ins yet use the
  "starting" revision spacing (1, 2, 5, 10 days). The task's reason says so. Check-ins (#13)
  soon outweigh it, because mastery replaces the default spacing.
