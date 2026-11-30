import { z } from "zod";

/** Shape of GET /subjects/{id}/analysis (only the parts the UI uses). */
export const analysisSchema = z.object({
  basis: z.object({ papers: z.number(), years: z.array(z.number()) }).passthrough(),
  topics: z.array(
    z.object({
      topic_id: z.string(),
      name: z.string(),
      unit_no: z.number(),
      papers: z.number(),
      in_last_n: z.number(),
      marks_per_paper: z.number(),
      trend: z.string().optional(),
    }),
  ),
  repeats: z.array(
    z.object({
      text: z.string(),
      times_asked: z.number(),
      years: z.array(z.number()),
      topic_id: z.string().nullable().optional(),
      questions: z.array(z.object({ id: z.string(), year: z.number() })).optional(),
    }),
  ),
  papers: z.array(z.object({ id: z.string(), label: z.string() })).default([]),
  matrix: z.record(z.string(), z.record(z.string(), z.number())).default({}),
  pool: z
    .object({
      level: z.string(),
      message: z.string(),
      approximate: z.boolean(),
    })
    .passthrough(),
});
export type Analysis = z.infer<typeof analysisSchema>;
export type TopicRow = Analysis["topics"][number];

/**
 * Sequential single-hue ramp (dataviz reference palette, blue 100→600):
 * light = few marks, dark = many. Zero uses the neutral surface.
 */
export const HEAT_STEPS = ["#cde2fb", "#9ec5f4", "#6da7ec", "#3987e5", "#256abf", "#184f95"];
export const HEAT_ZERO = "transparent";

export function heatColor(marks: number, max: number): string {
  if (marks <= 0 || max <= 0) return HEAT_ZERO;
  const index = Math.min(HEAT_STEPS.length - 1, Math.floor((marks / max) * HEAT_STEPS.length));
  return HEAT_STEPS[index];
}

/** Dark steps get light text so the number stays readable. */
export function heatTextClass(color: string): string {
  return HEAT_STEPS.indexOf(color) >= 3 ? "text-white" : "text-foreground";
}

export function matrixMax(matrix: Analysis["matrix"]): number {
  let max = 0;
  for (const row of Object.values(matrix)) for (const v of Object.values(row)) max = Math.max(max, v);
  return max;
}

export function trendLists(topics: TopicRow[]): { rising: TopicRow[]; falling: TopicRow[] } {
  return {
    rising: topics.filter((t) => t.trend === "rising"),
    falling: topics.filter((t) => t.trend === "falling"),
  };
}

export type Repeat = Analysis["repeats"][number];

/** The newest copy of a repeated question, to link to its page. */
export function latestQuestionId(r: Repeat): string | null {
  const qs = [...(r.questions ?? [])].sort((a, b) => b.year - a.year);
  return qs[0]?.id ?? null;
}
