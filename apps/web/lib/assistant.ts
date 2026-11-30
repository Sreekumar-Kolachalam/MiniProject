import { z } from "zod";

import { aiRequest } from "./ai";

/** College assistant (Step 5.1): answers only from verified college documents. */

export const assistantSourceSchema = z.object({
  kind: z.string(),
  title: z.string(),
  last_updated: z.string(),
  source_url: z.string().nullable(),
  snippet: z.string(),
  unconfirmed: z.boolean().optional(),
});
export const assistantAnswerSchema = z.object({
  known: z.boolean(),
  answer: z.string(),
  mode: z.enum(["search", "ai"]),
  sources: z.array(assistantSourceSchema),
});
export type AssistantAnswer = z.infer<typeof assistantAnswerSchema>;

export function askCollege(accessToken: string, question: string, fetchImpl: typeof fetch = fetch): Promise<AssistantAnswer> {
  return aiRequest(
    "/assistant/ask",
    accessToken,
    assistantAnswerSchema,
    { method: "POST", body: JSON.stringify({ question }) },
    fetchImpl,
  );
}

/** "About the institute · updated 1 Jul 2026" */
export function citationLabel(source: { title: string; last_updated: string; kind: string }): string {
  const date = new Date(`${source.last_updated}T00:00:00Z`);
  const when = Number.isNaN(date.getTime())
    ? source.last_updated
    : date.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  const what = source.kind === "announcement" ? "announcement" : "updated";
  return `${source.title} · ${what} ${when}`;
}
