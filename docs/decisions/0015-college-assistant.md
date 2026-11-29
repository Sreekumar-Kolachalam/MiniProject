# 0015 College assistant (Step 5.1)

**Status:** accepted (autonomous-build default, decision 0006). Easy to change.

- **Who keeps documents up to date:** admins of the app (role `admin`) add and update
  documents; the admin who saves a document is recorded as `verified_by`. Faculty could be
  allowed later by changing one policy.
- **Sources:** pasted text of public pages (website, calendar, handbook, exam rules) with the
  source URL and a "last updated" date; plus confirmed/official announcements of the college.
  No PDFs yet (paste the text). Phone numbers and emails are removed on indexing (`redact()`),
  so staff contact numbers never appear in answers.
- **Retrieval:** chunks of ~700 characters on paragraph/sentence boundaries; hybrid full-text
  (any query word, ranked) + MiniLM embeddings when on; only the student's own college.
- **"I don't know" rule:** a hit counts only if at least half of the question's key words
  appear in it, or its embedding similarity is at least 0.55. With no such hit the answer is
  "I don't know" plus who to ask (exam section, accounts office, hostel office, library, or the
  college office / class rep). Threshold tuned on the first 15 eval questions, reported on all 30
  and on the other 15 separately.
- **Without AI:** the answer is the best-matching sentence(s) of the top source, with the
  source list. **With AI on** (decision 0014 switches): a written answer only from those sources,
  with [n] citations; a model "I don't know" is passed through.
- **Eval data:** sample documents for the seed's fictional "Demo Institute of Technology",
  marked DEMO. Real college documents are a "needs you" task.
