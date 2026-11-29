# 0002: Deterministic core, LLM only as an optional layer

**Date:** 2026-11-29 · **Status:** accepted

**Decision:** Parsing, tagging, analysis, planning and search use regex, TF-IDF, embeddings, pandas and formulas. An LLM is only a fallback (e.g. a paper the splitter can't validate) or an opt-in feature, behind one wrapper with a kill switch.

**Why:** Free, fast, explainable and testable; the app keeps working if the LLM is off or over budget.

**Trade-off:** New paper formats need new regex rules instead of "just asking a model".
