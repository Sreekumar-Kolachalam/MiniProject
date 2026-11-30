import { ArrowRight, CalendarClock } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { FeedbackButton } from "@/components/feedback/feedback-button";
import { Deadlines } from "@/components/study/deadlines";
import { PlanView } from "@/components/study/plan-view";
import { loadAnnouncements } from "@/lib/announcements-server";
import { todayIST } from "@/lib/plan";
import { daysUntil, examCountdown, progress } from "@/lib/study";
import { loadStudy, toPlanTasks, type SubjectStudy } from "@/lib/study-server";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

export const metadata = { title: "Study for exam · StudyPilot" };

/** Change request #9: one place to plan — pick a subject, set the exam, follow the plan. */
export default function StudyPage() {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 p-4 sm:p-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Study for exam</h1>
        <p className="text-sm text-muted-foreground">
          Pick a subject, tell us when the exam is, and get a day-by-day plan: what to study, for how long, and which
          questions past papers ask on each topic.
        </p>
      </div>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading your subjects…</p>}>
        <StudyHub />
      </Suspense>
      <div className="flex justify-end"><FeedbackButton /></div>
    </main>
  );
}

async function StudyHub() {
  await connection();
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;
  if (!userId) redirect("/login?next=/study");
  const study = await loadStudy(supabase, userId);
  if (!study) redirect("/onboarding");
  const today = todayIST();
  const planned = study.items.filter((i) => i.plan);
  const announcements = (await loadAnnouncements(supabase, userId)) ?? [];

  return (
    <>
      <section aria-labelledby="pick-title" className="flex flex-col gap-3">
        <h2 id="pick-title" className="text-lg font-semibold">1 · Pick a subject</h2>
        {study.items.length === 0 ? (
          <p className="rounded-xl border border-dashed p-6 text-sm text-muted-foreground">
            No subjects yet. <Link href="/onboarding/subjects" className="underline">Choose your subjects</Link>.
          </p>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {study.items.map((item) => <SubjectCard key={item.subject.id} item={item} today={today} />)}
          </ul>
        )}
      </section>

      {planned.length > 0 && (
        <section aria-labelledby="today-title" className="flex flex-col gap-3">
          <h2 id="today-title" className="text-lg font-semibold">Today across your subjects</h2>
          <Deadlines items={announcements} />
          <PlanView
            tasks={toPlanTasks(planned)}
            today={today}
            planId={planned[0].plan!.id}
            notes={[...new Set(planned.flatMap((p) => p.plan!.notes))]}
            userId={userId}
          />
        </section>
      )}
    </>
  );
}

function SubjectCard({ item, today }: { item: SubjectStudy; today: string }) {
  const days = item.examDate ? daysUntil(today, item.examDate) : null;
  const p = progress(item.tasks);
  const href = item.plan ? `/study/${item.subject.id}` : `/study/${item.subject.id}/setup`;
  return (
    <li>
      <Link
        href={href}
        className="group flex h-full flex-col gap-3 rounded-xl border bg-card p-4 transition-all hover:-translate-y-0.5 hover:border-foreground/30 hover:shadow-md"
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="font-mono text-xs text-muted-foreground">{item.subject.code}</p>
            <p className="font-semibold leading-snug">{item.subject.name}</p>
          </div>
          <ArrowRight className="mt-1 size-4 shrink-0 opacity-50 transition-transform group-hover:translate-x-0.5" aria-hidden />
        </div>
        <p className={cn("inline-flex items-center gap-1.5 text-sm", days !== null && days <= 7 && days >= 0 ? "font-medium text-red-700 dark:text-red-300" : "text-muted-foreground")}>
          <CalendarClock className="size-4" aria-hidden />
          {days === null ? "No exam date yet" : examCountdown(days)}
        </p>
        {item.plan ? (
          <div className="mt-auto space-y-1">
            <div className="h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={p.percent} aria-valuemin={0} aria-valuemax={100} aria-label={`${item.subject.code} plan progress`}>
              <div className="h-full rounded-full bg-foreground" style={{ width: `${p.percent}%` }} />
            </div>
            <p className="text-xs text-muted-foreground">{p.done} of {p.total} sessions done · Open plan</p>
          </div>
        ) : (
          <p className="mt-auto inline-flex w-fit rounded-lg bg-foreground px-3 py-1.5 text-sm font-medium text-background">Make my plan</p>
        )}
      </Link>
    </li>
  );
}
