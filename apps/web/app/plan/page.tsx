import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";

import { AskAi } from "@/components/ai/ask-ai";
import { FeedbackButton } from "@/components/feedback/feedback-button";
import { buttonVariants } from "@/components/ui/button";
import { loadAiPrefs } from "@/lib/ai-features-server";
import { loadAnnouncements } from "@/lib/announcements-server";
import { todayIST, type PlanTask } from "@/lib/plan";
import { createClient } from "@/lib/supabase/server";

import { Deadlines } from "./deadlines";
import { PlanView } from "./plan-view";

export const metadata = { title: "My plan · StudyPilot" };

export default function PlanPage() {
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 p-4 sm:p-6">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold tracking-tight">My study plan</h1>
        <Link href="/dashboard" className="text-sm text-muted-foreground underline">Subjects</Link>
      </div>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading your plan…</p>}>
        <PlanContent />
      </Suspense>
      <div className="flex justify-end">
        <FeedbackButton />
      </div>
    </main>
  );
}

type TaskRow = {
  id: string;
  date: string;
  minutes: number;
  kind: PlanTask["kind"];
  reason: string | null;
  done: boolean;
  topic: { name: string } | { name: string }[] | null;
  plan_id: string;
};

async function PlanContent() {
  await connection();
  const supabase = await createClient();
  const { data: plans, error } = await supabase
    .from("study_plans")
    .select("id, subject_id, basis, generated_at, subject:subjects(code)")
    .order("generated_at", { ascending: false });
  if (error) return <p role="alert" className="text-sm text-destructive">Could not load your plan. Refresh to try again.</p>;

  const { data: claims } = await supabase.auth.getClaims();
  const announcements = (await loadAnnouncements(supabase, claims?.claims?.sub ?? "")) ?? [];
  const latest = new Map<string, NonNullable<typeof plans>[number]>();
  for (const p of plans ?? []) if (!latest.has(p.subject_id)) latest.set(p.subject_id, p);
  if (latest.size === 0) {
    return (
      <>
        <Deadlines items={announcements} />
        <div className="flex flex-col items-start gap-3 rounded-lg border p-4 text-sm">
          <p>You don&apos;t have a plan yet. Open a subject and press &ldquo;Make my study plan&rdquo;.</p>
          <Link href="/dashboard" className={buttonVariants()}>Choose a subject</Link>
        </div>
      </>
    );
  }

  const planIds = [...latest.values()].map((p) => p.id);
  const codeOf = new Map(
    [...latest.values()].map((p) => {
      const s = Array.isArray(p.subject) ? p.subject[0] : p.subject;
      return [p.id, s?.code ?? ""];
    }),
  );
  const { data: rows } = await supabase
    .from("plan_tasks")
    .select("id, date, minutes, kind, reason, done, plan_id, topic:syllabus_topics(name)")
    .in("plan_id", planIds)
    .order("date");
  const tasks: PlanTask[] = ((rows ?? []) as TaskRow[]).map((r) => {
    const topic = Array.isArray(r.topic) ? r.topic[0] : r.topic;
    return {
      id: r.id, date: r.date, minutes: r.minutes, kind: r.kind, reason: r.reason ?? "",
      done: r.done, topic: topic?.name ?? null, subject: codeOf.get(r.plan_id) ?? "",
    };
  });
  const ai = await loadAiPrefs();
  const notes = [...latest.values()].flatMap((p) => (p.basis as { notes?: string[] } | null)?.notes ?? []);

  return (
    <>
    <Deadlines items={announcements} />
    {ai.ai_features && (
      <AskAi label="Explain my week in plain words" feature={{ kind: "plan-explanation", body: { plan_id: planIds[0] } }} />
    )}
    <PlanView
      tasks={tasks}
      today={todayIST()}
      planId={planIds[0]}
      notes={[...new Set(notes)]}
      userId={claims?.claims?.sub ?? ""}
    />
    </>
  );
}
