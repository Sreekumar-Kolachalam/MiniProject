import { CalendarClock, Settings2 } from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { PlanNotesPicker } from "@/components/study/plan-notes-picker";
import { PlanView } from "@/components/study/plan-view";
import { buttonVariants } from "@/components/ui/button";
import { minutesLabel, todayIST } from "@/lib/plan";
import { pagesLabel } from "@/lib/plan-notes";
import { loadPlanNotes } from "@/lib/plan-notes-server";
import { daysUntil, examCountdown, progress, shortDay, topicsInPlan } from "@/lib/study";
import { loadStudy, toPlanTasks } from "@/lib/study-server";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Your exam plan · StudyPilot" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Step 4 of "Study for exam": the plan for one subject, and every topic with when/how long. */
export default function SubjectStudyPage({ params }: PageProps<"/study/[subjectId]">) {
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 p-4 sm:p-6">
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading your plan…</p>}>
        <SubjectPlan params={params} />
      </Suspense>
    </main>
  );
}

async function SubjectPlan({ params }: { params: Promise<{ subjectId: string }> }) {
  await connection();
  const { subjectId } = await params;
  if (!UUID.test(subjectId)) notFound();
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;
  if (!userId) redirect(`/login?next=/study/${subjectId}`);
  const study = await loadStudy(supabase, userId);
  const item = study?.items.find((i) => i.subject.id === subjectId);
  if (!item) notFound();
  if (!item.plan) redirect(`/study/${subjectId}/setup`);

  const [{ data: units }, notes] = await Promise.all([
    supabase.from("syllabus_units").select("unit_no, title, syllabus_topics(id, name)").eq("subject_id", subjectId).order("unit_no"),
    loadPlanNotes(supabase, userId, subjectId),
  ]);
  const notesReady = notes.choice?.status === "done";
  const today = todayIST();
  const days = item.examDate ? daysUntil(today, item.examDate) : null;
  const planned = topicsInPlan(item.tasks);
  const plannedIds = new Set(planned.map((t) => t.topicId));
  const skipped = (units ?? []).flatMap((u) => u.syllabus_topics.filter((t) => !plannedIds.has(t.id)));
  const p = progress(item.tasks);

  return (
    <>
      <Link href="/study" className="text-sm text-muted-foreground underline">← Study for exam</Link>
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1">
          <p className="font-mono text-sm text-muted-foreground">{item.subject.code}</p>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{item.subject.name}</h1>
          <p className="inline-flex items-center gap-1.5 text-sm">
            <CalendarClock className="size-4" aria-hidden />
            {days === null ? "No exam date" : `${examCountdown(days)} · ${shortDay(item.examDate!)}`}
            <span className="text-muted-foreground">· {p.done} of {p.total} sessions done</span>
          </p>
        </div>
        <Link href={`/study/${subjectId}/setup`} className={buttonVariants({ variant: "outline" })}>
          <Settings2 className="size-4" aria-hidden /> Change exam date or hours
        </Link>
      </header>

      <section aria-labelledby="when-title" className="flex flex-col gap-3">
        <h2 id="when-title" className="text-lg font-semibold">When to study</h2>
        <PlanView tasks={toPlanTasks([item])} today={today} planId={item.plan.id} notes={item.plan.notes} userId={userId} />
      </section>

      <PlanNotesPicker subjectId={subjectId} choice={notes.choice} options={notes.options} />

      <section aria-labelledby="what-title" className="flex flex-col gap-3">
        <div>
          <h2 id="what-title" className="text-lg font-semibold">What to study</h2>
          <p className="text-sm text-muted-foreground">Every topic in your plan, in the order you&apos;ll meet it. Open one to see the questions past papers ask on it.</p>
        </div>
        <ol className="flex flex-col divide-y rounded-xl border bg-card">
          {planned.map((t, i) => (
            <li key={t.topicId}>
              <Link href={`/study/${subjectId}/topics/${t.topicId}`} className="flex items-center gap-4 p-3 transition-colors hover:bg-muted/60">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-sm font-semibold">{i + 1}</span>
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{t.name}</span>
                  <span className="block text-xs text-muted-foreground">
                    {shortDay(t.firstDate)}{t.lastDate !== t.firstDate ? ` → ${shortDay(t.lastDate)}` : ""} · {minutesLabel(t.minutes)} over {t.sessions} session{t.sessions === 1 ? "" : "s"}
                    {t.revisions ? ` (${t.revisions} revision${t.revisions === 1 ? "" : "s"})` : ""}
                  </span>
                  {notesReady && (
                    <span className="block text-xs">
                      {notes.pages.get(t.topicId)?.length
                        ? `Read: ${pagesLabel(notes.pages.get(t.topicId)!)} of your notes`
                        : <span className="text-muted-foreground">Not in your notes</span>}
                    </span>
                  )}
                </span>
                {t.doneSessions === t.sessions && <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200">Done</span>}
              </Link>
            </li>
          ))}
        </ol>
        {skipped.length > 0 && (
          <details className="rounded-xl border p-3 text-sm">
            <summary className="cursor-pointer font-medium">Not in your plan ({skipped.length}): you said you know them, or there wasn&apos;t time</summary>
            <ul className="mt-2 flex flex-wrap gap-1.5">
              {skipped.map((t) => (
                <li key={t.id}>
                  <Link href={`/study/${subjectId}/topics/${t.id}`} className="inline-block rounded-full border px-2 py-0.5 text-xs hover:bg-muted">{t.name}</Link>
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>
    </>
  );
}
