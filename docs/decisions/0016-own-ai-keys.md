# 0016 Students choose their AI: standard or their own key (change requests #11, #12)

**Status:** accepted (decided by the project lead on 30 Nov 2026).

## Decision
- Settings → "Which AI should StudyPilot use?": **Standard (no AI)** (default) or **AI with my own key**.
- With their own key, AI **writes and explains** (Ask the college, search answers, "explain simply", example answers, plan text). Marks per topic, repeated questions and the study plan stay **calculated** (not AI), so they can be checked and are the same every time.
- **Providers:** a fixed list: OpenAI, Google Gemini, Groq, OpenRouter, DeepSeek, Mistral (OpenAI-compatible API over httpx) and Anthropic Claude (official `anthropic` SDK, approved for this). No custom URLs, so the server can't be pointed at internal addresses.
- **Keys:** sent once over HTTPS to the AI service, tested with one tiny request ("Reply with OK"), then stored **encrypted in Supabase Vault** via service-role-only functions. Students see the provider, model and last 4 characters; never the key. Never logged, never returned. Deleted when the student removes it or deletes their account.
- **Limits:** key tests 5/hour per student (so the server can't be used to check stolen keys); own-key AI 200 requests/day (the student pays; a cap against runaway use); the server's own AI keeps 20/day.
- **Unchanged rules:** names, emails and USNs are removed before anything is sent; "Never send my content to AI" still blocks plan and own-paper prompts; the admins' kill switch turns off all AI, own keys included.
- **#12:** Ask the college also answers from **unconfirmed** announcements, marked "Unconfirmed announcement: check before relying on it." and ranked after documents and trusted posts at equal relevance; **disputed** posts are never used.
