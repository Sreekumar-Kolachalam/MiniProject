import { z } from "zod";

import { aiRequest } from "./ai";

/** The learner model (change request #13): check-ins, quick checks and progress. */

export const topicProgressSchema = z.object({
  topic_id: z.string(),
  mastery: z.number().nullable(),
  level: z.enum(["starting", "getting_there", "exam_ready"]),
  level_label: z.string(),
  understanding: z.number().nullable(),
  check: z.tuple([z.number(), z.number()]).nullable(),
  sessions: z.number(),
});
export type TopicProgress = z.infer<typeof topicProgressSchema>;

export const profileSchema = z.object({
  pace: z.number(),
  pace_note: z.string().nullable(),
  sessions: z.number(),
  topics: z.array(topicProgressSchema),
  difficulty: z.record(z.string(), z.number()),
});
export type LearnerProfile = z.infer<typeof profileSchema>;

const checkinResultSchema = z.object({
  pace: z.number(),
  pace_note: z.string().nullable(),
  replanned: z.boolean(),
  message: z.string(),
});
export type CheckinResult = z.infer<typeof checkinResultSchema>;

export function getProfile(token: string, subjectId?: string, fetchImpl: typeof fetch = fetch): Promise<LearnerProfile> {
  const query = subjectId ? `?subject_id=${encodeURIComponent(subjectId)}` : "";
  return aiRequest(`/learner/profile${query}`, token, profileSchema, {}, fetchImpl);
}

export function sendCheckin(
  token: string,
  body: { task_id: string; actual_minutes: number; understanding: number | null },
  fetchImpl: typeof fetch = fetch,
): Promise<CheckinResult> {
  return aiRequest("/learner/checkin", token, checkinResultSchema, { method: "POST", body: JSON.stringify(body) }, fetchImpl);
}

export function sendQuickCheck(
  token: string,
  body: { topic_id: string; score: number; out_of: number },
  fetchImpl: typeof fetch = fetch,
): Promise<TopicProgress> {
  return aiRequest("/learner/check", token, topicProgressSchema, { method: "POST", body: JSON.stringify(body) }, fetchImpl);
}

/** "How long did it take?" quick answers, as a share of the planned time. */
export const TIME_CHOICES = [
  { label: "Less", factor: 0.5 },
  { label: "About right", factor: 1 },
  { label: "Longer", factor: 1.5 },
  { label: "Much longer", factor: 2 },
] as const;

export function minutesFor(planned: number, factor: number): number {
  return Math.min(600, Math.max(5, Math.round((planned * factor) / 5) * 5));
}

/** "How well do you understand it now?" 1-5, in plain words. */
export const UNDERSTANDING_LABELS: Record<number, string> = {
  1: "Lost",
  2: "Shaky",
  3: "Okay",
  4: "Good",
  5: "Could teach it",
};

/** Self-marking one practice question: could answer fully / partly / not yet. */
export const SELF_MARKS = [
  { label: "I could answer it", points: 2 },
  { label: "Partly", points: 1 },
  { label: "Not yet", points: 0 },
] as const;

export function percent(mastery: number | null): string {
  return mastery === null ? "–" : `${Math.round(mastery * 100)}%`;
}

/** "You take 1.5× the planned time" for the topic page, or null when on pace. */
export function paceLine(pace: number): string | null {
  if (Math.abs(pace - 1) < 0.15) return null;
  return pace > 1
    ? `You usually take ${pace.toFixed(1)}× the planned time, so your plan gives you more.`
    : `You usually finish in ${pace.toFixed(1)}× the planned time, so your plan gives you less.`;
}

export function difficultyLine(factor: number | undefined): string | null {
  if (factor === undefined || Math.abs(factor - 1) < 0.15) return null;
  return factor > 1 ? "Classmates usually need longer on this topic." : "Classmates usually finish this topic quickly.";
}
