import type { SupabaseClient } from "@supabase/supabase-js";

import type { CheckinRow, CheckRow } from "./progress";

type Named = { name: string } | { name: string }[] | null;
type Coded = { code: string } | { code: string }[] | null;
const one = <T,>(v: T | T[] | null): T | null => (Array.isArray(v) ? (v[0] ?? null) : v);

/**
 * A student's check-ins and quick checks (change request #16). RLS decides what comes back:
 * the student's own, or a sharing student's when a teacher of their college asks.
 */
export async function loadProgress(
  supabase: SupabaseClient,
  userId: string,
): Promise<{ checkins: CheckinRow[]; checks: CheckRow[] } | null> {
  const [checkins, checks] = await Promise.all([
    supabase
      .from("task_checkins")
      .select("topic_id, kind, planned_minutes, actual_minutes, understanding, created_at, topic:syllabus_topics(name), subject:subjects(code)")
      .eq("user_id", userId)
      .order("created_at")
      .limit(1000),
    supabase
      .from("topic_checks")
      .select("topic_id, score, out_of, created_at, topic:syllabus_topics(name)")
      .eq("user_id", userId)
      .order("created_at")
      .limit(1000),
  ]);
  if (checkins.error || checks.error) return null;
  return {
    checkins: (checkins.data ?? []).map((r) => ({
      topic_id: r.topic_id,
      kind: r.kind,
      planned_minutes: r.planned_minutes,
      actual_minutes: r.actual_minutes,
      understanding: r.understanding,
      created_at: r.created_at,
      topic: one(r.topic as Named)?.name ?? null,
      subject: one(r.subject as Coded)?.code ?? null,
    })),
    checks: (checks.data ?? []).map((r) => ({
      topic_id: r.topic_id,
      score: r.score,
      out_of: r.out_of,
      created_at: r.created_at,
      topic: one(r.topic as Named)?.name ?? null,
    })),
  };
}
