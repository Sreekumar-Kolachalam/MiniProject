import { z } from "zod";

import { addDays, todayIST } from "./plan";

export const CONFIDENCE_LABELS = ["", "New to me", "Shaky", "Okay", "Good", "I know this"] as const;

export function setupSchema(today: string = todayIST()) {
  return z.object({
    examDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Choose your exam date")
      .refine((d) => d > today, "The exam date must be after today")
      .refine((d) => d <= addDays(today, 366), "Choose a date within the next year"),
    hoursPerDay: z.coerce
      .number({ error: "Enter how many hours you can study a day" })
      .min(0.5, "At least half an hour a day")
      .max(16, "At most 16 hours a day"),
  });
}

export type SetupErrors = Partial<Record<"examDate" | "hoursPerDay", string>>;

export function validateSetup(
  raw: { examDate: string; hoursPerDay: string },
  today?: string,
): { ok: true; examDate: string; hoursPerDay: number } | { ok: false; errors: SetupErrors } {
  const result = setupSchema(today).safeParse(raw);
  if (result.success) return { ok: true, ...result.data };
  const errors: SetupErrors = {};
  for (const issue of result.error.issues) {
    const key = issue.path[0] as keyof SetupErrors;
    errors[key] ??= issue.message;
  }
  return { ok: false, errors };
}
