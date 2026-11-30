import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { SetupForm, type SetupUnit } from "@/components/study/setup-form";
import { addDays, todayIST } from "@/lib/plan";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Plan your exam · StudyPilot" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Steps 2 and 3 of "Study for exam": exam date and hours, then how confident you are per topic. */
export default function StudySetupPage({ params }: PageProps<"/study/[subjectId]/setup">) {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 p-4 sm:p-6">
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
        <SetupContent params={params} />
      </Suspense>
    </main>
  );
}

async function SetupContent({ params }: { params: Promise<{ subjectId: string }> }) {
  await connection();
  const { subjectId } = await params;
  if (!UUID.test(subjectId)) notFound();
  const supabase = await createClient();
  const [subject, units, exam, confidence] = await Promise.all([
    supabase.from("subjects").select("id, code, name").eq("id", subjectId).maybeSingle(),
    supabase.from("syllabus_units").select("unit_no, title, syllabus_topics(id, name)").eq("subject_id", subjectId).order("unit_no"),
    supabase.from("exams").select("exam_date").eq("subject_id", subjectId).maybeSingle(),
    supabase.from("topic_confidence").select("topic_id, score"),
  ]);
  if (!subject.data) notFound();
  if (units.error) return <p role="alert" className="text-sm text-destructive">Could not load the syllabus. Refresh to try again.</p>;

  const setupUnits: SetupUnit[] = (units.data ?? []).map((u) => ({
    unitNo: u.unit_no,
    title: u.title,
    topics: [...u.syllabus_topics].sort((a, b) => a.name.localeCompare(b.name)),
  }));
  return (
    <>
      <Link href="/study" className="text-sm text-muted-foreground underline">← Study for exam</Link>
      <div className="space-y-1">
        <p className="text-sm text-muted-foreground">Steps 2 and 3 · {subject.data.code}</p>
        <h1 className="text-2xl font-semibold tracking-tight">When is your {subject.data.name} exam?</h1>
        <p className="text-sm text-muted-foreground">
          Set the exam date and how long you can study each day, then mark the topics you already know. We&apos;ll plan
          the rest: high-mark topics first, revision before you forget, and past papers in the last days.
        </p>
      </div>
      <SetupForm
        subjectId={subject.data.id}
        units={setupUnits}
        initialExamDate={exam.data?.exam_date ?? addDays(todayIST(), 21)}
        initialConfidence={Object.fromEntries((confidence.data ?? []).map((c) => [c.topic_id, c.score]))}
      />
    </>
  );
}
