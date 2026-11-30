/**
 * "Study for exam" (change request #9): small pure helpers behind the /study pages.
 */

export type StudyTask = {
  id: string;
  date: string; // YYYY-MM-DD
  minutes: number;
  kind: "study" | "revision" | "pyq";
  reason: string;
  done: boolean;
  topicId: string | null;
  topicName: string | null;
};

/** Whole days from `today` to `examDate` (both YYYY-MM-DD, India dates). */
export function daysUntil(today: string, examDate: string): number {
  const ms = Date.parse(`${examDate}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`);
  return Math.round(ms / 86_400_000);
}

export function examCountdown(days: number): string {
  if (days === 0) return "Exam today";
  if (days === 1) return "Exam tomorrow";
  if (days > 1) return `Exam in ${days} days`;
  return days === -1 ? "Exam was yesterday" : `Exam was ${-days} days ago`;
}

export function progress(tasks: StudyTask[]): { done: number; total: number; percent: number } {
  const done = tasks.filter((t) => t.done).length;
  return { done, total: tasks.length, percent: tasks.length ? Math.round((100 * done) / tasks.length) : 0 };
}

export type TopicInPlan = {
  topicId: string;
  name: string;
  minutes: number;
  sessions: number;
  firstDate: string;
  lastDate: string;
  revisions: number;
  doneSessions: number;
  reason: string;
};

/** One row per topic: how long, how many sessions and when it's planned; earliest first. */
export function topicsInPlan(tasks: StudyTask[]): TopicInPlan[] {
  const byTopic = new Map<string, TopicInPlan>();
  for (const t of tasks) {
    if (!t.topicId || !t.topicName) continue; // past-paper days have no single topic
    const row = byTopic.get(t.topicId) ?? {
      topicId: t.topicId, name: t.topicName, minutes: 0, sessions: 0, firstDate: t.date, lastDate: t.date,
      revisions: 0, doneSessions: 0, reason: "",
    };
    row.minutes += t.minutes;
    row.sessions += 1;
    row.revisions += t.kind === "revision" ? 1 : 0;
    row.doneSessions += t.done ? 1 : 0;
    if (t.date < row.firstDate) row.firstDate = t.date;
    if (t.date > row.lastDate) row.lastDate = t.date;
    if (t.kind === "study" && !row.reason) row.reason = t.reason;
    byTopic.set(t.topicId, row);
  }
  return [...byTopic.values()].sort((a, b) => a.firstDate.localeCompare(b.firstDate) || a.name.localeCompare(b.name));
}

export type PastQuestion = { id: string; text: string; marks: number | null; year: number; examType: string };
export type RepeatInfo = { text: string; times_asked: number; questions?: { id: string }[] };
export type LikelyQuestion = { question: PastQuestion; timesAsked: number; years: number[] };

/**
 * Past questions on a topic, most likely first: the analysis' repeated questions (asked in
 * several papers) become one entry with the count, then the rest, newest first.
 */
export function likelyQuestions(questions: PastQuestion[], repeats: RepeatInfo[]): LikelyQuestion[] {
  const byId = new Map(questions.map((q) => [q.id, q]));
  const used = new Set<string>();
  const out: LikelyQuestion[] = [];
  for (const r of repeats) {
    const members = (r.questions ?? []).map((m) => byId.get(m.id)).filter((q): q is PastQuestion => Boolean(q));
    if (!members.length) continue;
    members.forEach((q) => used.add(q.id));
    const newest = [...members].sort((a, b) => b.year - a.year)[0];
    out.push({ question: newest, timesAsked: r.times_asked, years: [...new Set(members.map((q) => q.year))].sort() });
  }
  out.sort((a, b) => b.timesAsked - a.timesAsked);
  const rest = questions
    .filter((q) => !used.has(q.id))
    .sort((a, b) => b.year - a.year || a.text.localeCompare(b.text))
    .map((q) => ({ question: q, timesAsked: 1, years: [q.year] }));
  return [...out, ...rest];
}

/** "Mon 1 Dec" for a YYYY-MM-DD India date (fixed names, same on server and browser). */
export function shortDay(day: string): string {
  const d = new Date(`${day}T00:00:00Z`);
  const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${days[d.getUTCDay()]} ${d.getUTCDate()} ${months[d.getUTCMonth()]}`;
}
