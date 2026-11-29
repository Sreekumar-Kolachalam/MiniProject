import { z } from "zod";

import { aiRequest } from "./ai";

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
  | { kind: "example-answer"; body: { question_id: string; guide: string } };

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
