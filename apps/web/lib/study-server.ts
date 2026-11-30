import type { SupabaseClient } from "@supabase/supabase-js";

import { loadStudentSubjects, type StudentContext } from "./my-subjects-server";
import type { Subject } from "./onboarding";
import type { PlanTask } from "./plan";
import type { StudyTask } from "./study";

export type SubjectStudy = {
  subject: Subject;
  examDate: string | null;
  plan: { id: string; generatedAt: string; notes: string[] } | null;
  tasks: StudyTask[];
};

type TaskRow = {
  id: string; date: string; minutes: number; kind: StudyTask["kind"]; reason: string | null; done: boolean; plan_id: string;
  topic: { id: string; name: string } | { id: string; name: string }[] | null;
};

/** Everything the /study pages need for one student: their subjects, exam dates, latest plans and tasks. */
export async function loadStudy(
  supabase: SupabaseClient,
  userId: string,
): Promise<{ ctx: StudentContext; items: SubjectStudy[] } | null> {
  const ctx = await loadStudentSubjects(supabase, userId);
  if (!ctx) return null;
  const subjects = ctx.chosen.length ? ctx.chosen : ctx.offered;
  const ids = subjects.map((s) => s.id);
  if (!ids.length) return { ctx, items: [] };

  const [exams, plans] = await Promise.all([
    supabase.from("exams").select("subject_id, exam_date").in("subject_id", ids),
    supabase.from("study_plans").select("id, subject_id, basis, generated_at").in("subject_id", ids).order("generated_at", { ascending: false }),
  ]);
  const latest = new Map<string, { id: string; generated_at: string; basis: unknown }>();
  for (const p of plans.data ?? []) if (!latest.has(p.subject_id)) latest.set(p.subject_id, p);
  const planIds = [...latest.values()].map((p) => p.id);
  const { data: rows } = planIds.length
    ? await supabase
        .from("plan_tasks")
        .select("id, date, minutes, kind, reason, done, plan_id, topic:syllabus_topics(id, name)")
        .in("plan_id", planIds)
        .order("date")
    : { data: [] as TaskRow[] };

  const examOf = new Map((exams.data ?? []).map((e) => [e.subject_id as string, e.exam_date as string]));
  return {
    ctx,
    items: subjects.map((subject) => {
      const plan = latest.get(subject.id);
      const tasks = ((rows ?? []) as TaskRow[])
        .filter((r) => plan && r.plan_id === plan.id)
        .map((r) => {
          const topic = Array.isArray(r.topic) ? r.topic[0] : r.topic;
          return {
            id: r.id, date: r.date, minutes: r.minutes, kind: r.kind, reason: r.reason ?? "", done: r.done,
            topicId: topic?.id ?? null, topicName: topic?.name ?? null,
          };
        });
      return {
        subject,
        examDate: examOf.get(subject.id) ?? null,
        plan: plan
          ? { id: plan.id, generatedAt: plan.generated_at, notes: ((plan.basis as { notes?: string[] } | null)?.notes ?? []) }
          : null,
        tasks,
      };
    }),
  };
}

/** The shape the existing PlanView expects. */
export function toPlanTasks(items: SubjectStudy[]): PlanTask[] {
  return items.flatMap((it) =>
    it.tasks.map((t) => ({
      id: t.id, date: t.date, minutes: t.minutes, kind: t.kind, reason: t.reason, done: t.done,
      topic: t.topicName, subject: it.subject.code,
    })),
  );
}
