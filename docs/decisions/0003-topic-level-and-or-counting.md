# 0003: Analyse at topic level and count OR choices once

**Date:** 2026-11-29 · **Status:** accepted

**Decision:** Analysis and planning work on `syllabus_topics`, not just units. Both sides of each OR choice are stored (`is_or_alternative`, shared `or_group`) but marks totals count one side (the average of the two).

**Why:** The prototype showed VTU units are evenly weighted (2 questions x 20 marks per module), so unit totals carry almost no signal, and counting both OR sides made every paper total 200 marks instead of 100.

**Trade-off:** Topic tagging must be accurate, and accuracy must be measured on unseen papers.
