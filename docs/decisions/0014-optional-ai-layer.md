# 0014 Optional AI layer (Step 4.2)

**Status:** accepted (autonomous-build default, decision 0006). Easy to change.

## Decision
- **Off unless three switches are on:** the server provider (`LLM_PROVIDER` = `ollama` or
  `anthropic`; default `off`), the global kill switch (`app_flags.ai`, admins flip it in the
  app without a redeploy), and the student's own "AI features" setting (default off).
- **Providers:** `ollama` for local development (REST API at `OLLAMA_URL`, model `LLM_MODEL`,
  default `llama3.2`). Hosted: the Claude API through the official `anthropic` Python SDK,
  default model `claude-opus-5-5` (override with `LLM_MODEL`), low effort, server-side refusal
  fallback on. The `anthropic` package is **not installed yet**: it is not on the allowed list
  and needs your approval. Until then the hosted provider reports "not installed" and the app
  behaves as AI-off.
- **Cache:** responses are cached by a SHA-256 of provider + model + prompt (`llm_cache`,
  service role only, 30 days).
- **Limits:** 20 AI requests per student per day (cached answers are free).
- **Privacy:** every prompt is passed through `redact()` (USNs, phones, emails, labelled names).
  Prompts are built only from syllabus, question and note text and the student's plan, never
  from profile fields. "Never send my content to AI" blocks features that use the student's own
  data (plan explanations, the parsing fallback for their uploads).
- **Features:** friendlier plan explanation, "explain this topic simply", a written answer for
  search built only from the retrieved sources with [n] citations, and an example answer for a
  question. Each has a deterministic fallback that is shown when AI is off.
- **Parsing fallback:** only when the regex splitter's result fails validation: one LLM call
  returns JSON questions (checked with pydantic and the same validation); otherwise the paper
  stays in review.
