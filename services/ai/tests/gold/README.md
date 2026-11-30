# Gold set: the correct answer for each paper

One JSON file per question paper. The Step 1.2 parser is tested against these: it must
produce exactly these questions, parts and marks (target: 100% on these 5 VTU papers).

The 5 files here are **drafts** made from the prototype parser's output. They only become
"gold" after a person checks them against the real PDF. The test skips any file with
`"verified": false`, so Step 1.2 can't pass on unchecked drafts.

## How to check one paper (about 10 minutes)
1. Open the PDF from `services/ai/tests/fixtures/papers/` next to its JSON file here.
2. For every question in the PDF, check the matching entry:
   - `module`: the "Module – N" heading it sits under.
   - `q_no` and `part`: e.g. Q.3 b → `"q_no": 3, "part": "b"` (`""` if the question has no a/b/c).
   - `marks`: the number in the marks column.
   - `or_group`: VTU pairs Q.1 OR Q.2, Q.3 OR Q.4, … Both sides get the same group (`"Q3/Q4"`)
     and `"is_or_alternative": true`.
   - `text`: should start and end like the PDF. Small spacing or punctuation differences are
     fine, but missing or extra sentences are not.
3. Check nothing is missing or extra: count the sub-questions in the PDF and compare.
   Each main question's marks must add up to 20.
4. Fix anything wrong directly in the JSON. Add a line to `notes` saying what you changed.
5. Set `"verified": true` and `"verified_by": "<your name>"`, then commit.

## Unseen papers (Step 1.3)
Papers the tagger has never seen go in `tests/gold/unseen/`, in the same format, with an extra
`"topic"` field on each question (the syllabus topic name it belongs to).
