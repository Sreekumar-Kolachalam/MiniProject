/**
 * Progress over time (change request #16): formulas only, no AI.
 *
 * The data comes from check-ins (#13: planned vs actual minutes and understanding 1-5 after
 * each study or revision session) and quick checks (scores). Pace uses the same weights as
 * the AI service's learner model (services/ai/app/learner/model.py), so the charts and the
 * plan agree.
 */

export type CheckinRow = {
  topic_id: string | null;
  topic: string | null;
  subject: string | null;
  kind: string;
  planned_minutes: number;
  actual_minutes: number;
  understanding: number | null;
  created_at: string;
};

export type CheckRow = { topic_id: string; topic: string | null; score: number; out_of: number; created_at: string };

export type Point = { label: string; value: number; detail?: string };

/** Same as learner/model.py. */
export const PACE_WEIGHT = 0.3;
const RATIO_MIN = 0.25;
const RATIO_MAX = 4;
/** A change of less than this (10%) is "steady". */
export const SAME = 0.1;

const byDate = <T extends { created_at: string }>(rows: T[]) =>
  [...rows].sort((a, b) => a.created_at.localeCompare(b.created_at));

export function shortDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

// -- per topic --------------------------------------------------------------------------
export type TopicSessions = { topicId: string; topic: string; subject: string | null; sessions: CheckinRow[] };

/** Each topic's sessions in date order; topics with the most sessions first. */
export function topicSessions(checkins: CheckinRow[]): TopicSessions[] {
  const groups = new Map<string, TopicSessions>();
  for (const row of byDate(checkins)) {
    if (!row.topic_id) continue;
    const group = groups.get(row.topic_id) ?? {
      topicId: row.topic_id,
      topic: row.topic ?? "Topic",
      subject: row.subject,
      sessions: [],
    };
    group.sessions.push(row);
    groups.set(row.topic_id, group);
  }
  return [...groups.values()].sort(
    (a, b) => b.sessions.length - a.sessions.length || a.topic.localeCompare(b.topic),
  );
}

/** Minutes per session for one topic, as chart points ("Study", "Revision 1", ...). */
export function minutesPoints(sessions: CheckinRow[]): Point[] {
  let revision = 0;
  return sessions.map((s) => {
    const name = s.kind === "revision" ? `Revision ${++revision}` : s.kind === "study" ? "Study" : "Practice";
    return { label: shortDate(s.created_at), value: s.actual_minutes, detail: `${name}: ${s.actual_minutes} min` };
  });
}

export type Change = { from: number; to: number; fraction: number; text: string };

/** First vs latest session: "60 → 30 min, 50% faster". Null with fewer than two sessions. */
export function timeChange(sessions: CheckinRow[]): Change | null {
  if (sessions.length < 2) return null;
  const from = sessions[0].actual_minutes;
  const to = sessions[sessions.length - 1].actual_minutes;
  const fraction = (from - to) / from;
  const pct = Math.round(Math.abs(fraction) * 100);
  const text =
    Math.abs(fraction) < SAME
      ? `${from} → ${to} min, about the same`
      : fraction > 0
        ? `${from} → ${to} min, ${pct}% faster`
        : `${from} → ${to} min, ${pct}% slower`;
  return { from, to, fraction, text };
}

// -- overall ----------------------------------------------------------------------------
/** Pace after each session: weighted average of actual ÷ planned (1 = as planned). */
export function pacePoints(checkins: CheckinRow[]): Point[] {
  let pace: number | null = null;
  return byDate(checkins).map((c) => {
    const ratio = clamp(c.actual_minutes / c.planned_minutes, RATIO_MIN, RATIO_MAX);
    pace = pace === null ? ratio : PACE_WEIGHT * ratio + (1 - PACE_WEIGHT) * pace;
    const rounded = Math.round(pace * 100) / 100;
    return {
      label: shortDate(c.created_at),
      value: rounded,
      detail: `${c.actual_minutes} of ${c.planned_minutes} planned min · pace ${rounded}×`,
    };
  });
}

/** Understanding (1–5) after each session that has a rating. */
export function understandingPoints(checkins: CheckinRow[]): Point[] {
  return byDate(checkins)
    .filter((c) => c.understanding !== null)
    .map((c) => ({
      label: shortDate(c.created_at),
      value: c.understanding as number,
      detail: `${c.topic ?? "Topic"}: ${c.understanding}/5`,
    }));
}

/** Quick-check scores as a percentage. */
export function checkPoints(checks: CheckRow[]): Point[] {
  return byDate(checks).map((c) => ({
    label: shortDate(c.created_at),
    value: Math.round((c.score / c.out_of) * 100),
    detail: `${c.topic ?? "Topic"}: ${c.score}/${c.out_of}`,
  }));
}

// -- the headline ------------------------------------------------------------------------
export type Trend = "improving" | "steady" | "needs help" | "not enough data";

const mean = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;

/**
 * Improving: later sessions take relatively less time than earlier ones (pace down by 10%+)
 * or understanding went up by half a point or more. Needs help: pace up 10%+ or recent
 * understanding 2 or below. Earlier = first half of the sessions, later = second half.
 */
export function trend(checkins: CheckinRow[]): Trend {
  const rows = byDate(checkins);
  if (rows.length < 2) return "not enough data";
  const half = Math.floor(rows.length / 2);
  const ratio = (c: CheckinRow) => clamp(c.actual_minutes / c.planned_minutes, RATIO_MIN, RATIO_MAX);
  const early = mean(rows.slice(0, half).map(ratio));
  const late = mean(rows.slice(-half).map(ratio));
  const rated = rows.filter((c) => c.understanding !== null).map((c) => c.understanding as number);
  const rh = Math.floor(rated.length / 2);
  const understandingUp = rated.length >= 2 && mean(rated.slice(-rh)) - mean(rated.slice(0, rh)) >= 0.5;
  const recentLow = rated.length > 0 && mean(rated.slice(-Math.min(2, rated.length))) <= 2;
  if (late <= early * (1 - SAME) || understandingUp) return "improving";
  if (late >= early * (1 + SAME) || recentLow) return "needs help";
  return "steady";
}

export type Summary = { sessions: number; minutes: number; topics: number; fasterTopics: number; trend: Trend };

export function summary(checkins: CheckinRow[]): Summary {
  const topics = topicSessions(checkins);
  return {
    sessions: checkins.length,
    minutes: checkins.reduce((s, c) => s + c.actual_minutes, 0),
    topics: topics.length,
    fasterTopics: topics.filter((t) => (timeChange(t.sessions)?.fraction ?? 0) >= SAME).length,
    trend: trend(checkins),
  };
}

export const TREND_TEXT: Record<Trend, string> = {
  improving: "Improving",
  steady: "Steady",
  "needs help": "Needs help",
  "not enough data": "Not enough data yet",
};
