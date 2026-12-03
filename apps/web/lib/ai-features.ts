import { z } from "zod";

import { aiBaseUrl, aiRequest } from "./ai";

/** Optional AI features (decision 0014). The app works fully without them. */

export const aiAnswerSchema = z.object({
  available: z.boolean(),
  text: z.string().nullable(),
  reason: z.string().nullable(),
  cached: z.boolean(),
  sources: z.array(
    z.object({
      kind: z.string(),
      title: z.string().nullable(),
      source: z.string().nullable().optional(),
      year: z.number().nullable().optional(),
    }).passthrough(),
  ),
});
export type AiAnswer = z.infer<typeof aiAnswerSchema>;

export type AiFeature =
  | { kind: "plan-explanation"; body: { plan_id: string } }
  | { kind: "topic"; body: { topic_id: string } }
  | { kind: "search-answer"; body: { q: string; subject_id?: string } }
  | { kind: "example-answer"; body: { question_id: string; guide: string } }
  | { kind: "notes-answer"; body: { question_id: string; note_id: string } };

/** Is any AI chosen? (Shows "Ask AI", tutor and explain buttons.) */
export function aiChosen(llm: LlmSettings | null, prefs: AiPrefs): boolean {
  return llm ? llm.mode !== "standard" : prefs.ai_features; // no choice yet: the old switch
}

/** The settings to show: a student who only had the old "AI features" switch on is on built-in AI. */
export function effectiveLlm(llm: LlmSettings | null, prefs: AiPrefs): LlmSettings {
  if (llm) return llm;
  return prefs.ai_features ? { ...LLM_DEFAULT, mode: "builtin" } : LLM_DEFAULT;
}

export const aiStatusSchema = z.object({ server: z.boolean(), mode: z.string() }).passthrough();

export function askAi(accessToken: string, feature: AiFeature, fetchImpl: typeof fetch = fetch): Promise<AiAnswer> {
  return aiRequest(
    `/ai/${feature.kind}`,
    accessToken,
    aiAnswerSchema,
    { method: "POST", body: JSON.stringify(feature.body) },
    fetchImpl,
  );
}

export type AiPrefs = { ai_features: boolean; never_send_content: boolean };
export const AI_PREFS_DEFAULT: AiPrefs = { ai_features: false, never_send_content: false };

/** Source labels for "[1] ..." citations under an AI answer. */
export function sourceLabel(source: AiAnswer["sources"][number], index: number): string {
  const where = [source.source ?? source.kind, source.year].filter(Boolean).join(", ");
  return `[${index + 1}] ${source.title ?? "Untitled"}${where ? ` (${where})` : ""}`;
}

// -- Which AI: standard, StudyPilot's built-in AI (#15) or the student's own key (#11) --------

export type LlmMode = "standard" | "builtin" | "own_key";
export type LlmSettings = { mode: LlmMode; provider: string | null; model: string | null; key_hint: string | null };
export const LLM_DEFAULT: LlmSettings = { mode: "standard", provider: null, model: null, key_hint: null };

/** Same fixed list as the AI service (services/ai/app/llm/providers.py). Keys only ever go to these. */
export const LLM_PROVIDERS = [
  { id: "openai", label: "OpenAI", example: "gpt-4o-mini", keyHint: "sk-…" },
  { id: "gemini", label: "Google Gemini", example: "gemini-2.5-flash", keyHint: "AIza…" },
  { id: "anthropic", label: "Anthropic Claude", example: "claude-opus-5-5", keyHint: "sk-ant-…" },
  { id: "groq", label: "Groq", example: "llama-3.3-70b-versatile", keyHint: "gsk_…" },
  { id: "openrouter", label: "OpenRouter (many models)", example: "openai/gpt-4o-mini", keyHint: "sk-or-…" },
  { id: "deepseek", label: "DeepSeek", example: "deepseek-chat", keyHint: "sk-…" },
  { id: "mistral", label: "Mistral", example: "mistral-small-latest", keyHint: "…" },
] as const;

export function providerLabel(id: string | null): string {
  return LLM_PROVIDERS.find((p) => p.id === id)?.label ?? "Unknown provider";
}

const keySavedSchema = z.object({ provider: z.string(), model: z.string(), key_hint: z.string() });

/** Sends the key once to the AI service, which tests it and stores it encrypted. */
export function saveLlmKey(
  accessToken: string,
  body: { provider: string; model: string; api_key: string },
  fetchImpl: typeof fetch = fetch,
) {
  return aiRequest("/llm/key", accessToken, keySavedSchema, { method: "POST", body: JSON.stringify(body) }, fetchImpl);
}

export async function deleteLlmKey(accessToken: string, fetchImpl: typeof fetch = fetch): Promise<boolean> {
  const response = await fetchImpl(`${aiBaseUrl()}/llm/key`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  return response.ok;
}
