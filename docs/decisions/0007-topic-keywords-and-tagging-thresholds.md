# 0007: BCS501 topic keywords and tagging thresholds

**Date:** 2026-11-29 · **Status:** accepted (default chosen in autonomous mode; easy to change)

**Decision:**
- The prototype's 71 extra keywords (per unit) were moved to the topic they clearly belong to (e.g. `cocomo` → Empirical Estimation Models, `scrum` → Other Agile Process Models). See `supabase/seed.sql`.
- Tagging order: keywords → TF-IDF (accept ≥ 0.20 similarity) → embeddings (accept ≥ 0.45). Below **0.5 confidence** a question gets no topic and goes to the admin review queue.
- The printed module boosts topics in that unit (×1.5 for keywords, ×1.15 for similarity). A tag that disagrees with the printed module loses 20% confidence.
- Embeddings are optional (`EMBEDDINGS=off`, or the slim Docker image without PyTorch). Without them, questions are tagged by keywords + TF-IDF and no embedding is stored.

**Why:** Keeps the prototype's 98% unit agreement on the original papers while sending genuinely unclear questions to a person instead of guessing.

**Revisit when:** topic labels for unseen papers exist (`tests/gold/unseen/`, `tests/gold/topics/`), so the thresholds can be tuned on real accuracy numbers.
