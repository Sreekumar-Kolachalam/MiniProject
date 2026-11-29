/** Helpers for the plan screens (pure, easy to test). */

export type PlanTask = {
  id: string;
  date: string; // YYYY-MM-DD
  minutes: number;
  kind: "study" | "revision" | "pyq";
  reason: string;
  done: boolean;
  topic: string | null;
  subject: string;
};

/** Today's date in India, as YYYY-MM-DD (the plan's days are IST days). */
export function todayIST(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(now);
}

export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Monday..Sunday of the week containing `day`. */
export function weekOf(day: string): string[] {
  const weekday = (new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7; // Monday = 0
  const monday = addDays(day, -weekday);
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
}

const KIND_ORDER: Record<PlanTask["kind"], number> = { revision: 0, pyq: 1, study: 2 };

/** A day's tasks in a stable order: revisions, past papers, then study, by topic name. */
/** Today and the following days, for the "next 7 days" view. */
export function nextDays(today: string, count = 7): string[] {
  return Array.from({ length: count }, (_, i) => addDays(today, i));
}

export function tasksOn(tasks: PlanTask[], day: string): PlanTask[] {
  return tasks
    .filter((t) => t.date === day)
    .sort(
      (a, b) =>
        KIND_ORDER[a.kind] - KIND_ORDER[b.kind] ||
        (a.topic ?? "").localeCompare(b.topic ?? "") ||
        a.id.localeCompare(b.id),
    );
}

export function missedTasks(tasks: PlanTask[], today: string): PlanTask[] {
  return tasks.filter((t) => t.date < today && !t.done);
}

export function minutesLabel(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h ? (m ? `${h} h ${m} min` : `${h} h`) : `${m} min`;
}

export const KIND_LABEL: Record<PlanTask["kind"], string> = {
  study: "Study",
  revision: "Revise",
  pyq: "Past papers",
};
