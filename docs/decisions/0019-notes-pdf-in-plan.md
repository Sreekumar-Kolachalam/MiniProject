# 0019: A notes PDF in the study plan (change request #22)

**Decision.** A student picks one notes PDF per subject. The AI service reads it page by page and
tags each page to a syllabus topic with the same tagger as exam questions (keywords → TF-IDF →
embeddings when available). The plan shows "Read: pages 12–15" per topic and "Answer likely on
page 13" per past question; topics without pages say "Not in your notes". No AI in any of this.

**How pages are matched.**
- A page keeps a topic only if the topic's name/keyword is on it or the match is ≥ 0.6 (pages are
  long, so weaker word overlap is chance).
- Up to 2 untagged pages between two pages of the same topic join it; a note uploaded for one
  topic gives that topic to its remaining untagged pages.
- Past question → page: the share of the question's key words found on the page (exam words like
  "explain" or "neat diagram" removed), at least half and at least 2 words, best 2 pages. Done in
  SQL as the student (`note_pages_for_questions`), so it stays current as papers are added.
- A student can fix a topic's pages; fixes are theirs only (`plan_note_fixes`).

**No background worker needed.** Choosing a PDF calls `POST /notes/{id}/pages`, which reads the
note in the AI service after answering (processing the note first if it never was). The
`index_note_pages` worker job does the same where a worker runs. A note being read is not started
twice.

**Access.** Only notes the student can already read (own, or shared in their university), PDFs,
not failed. Page text is readable only with its note; only the service writes it. Optional AI
"Write the answer from my notes" sends only those pages, and respects "never send my content".
