import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { addDays, todayIST } from "@/lib/plan";
import { createClient } from "@/lib/supabase/server";

import { SetupForm, type SetupUnit } from "./setup-form";

export const metadata = { title: "Plan setup · StudyPilot" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function SetupPage({ params }: PageProps<"/subjects/[subjectId]/setup">) {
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
    supabase
      .from("syllabus_units")
      .select("unit_no, title, syllabus_topics(id, name)")
      .eq("subject_id", subjectId)
      .order("unit_no"),
    supabase.from("exams").select("exam_date").eq("subject_id", subjectId).maybeSingle(),
    supabase.from("topic_confidence").select("topic_id, score"),
  ]);
  if (!subject.data) notFound();
  if (units.error) {
    return <p role="alert" className="text-sm text-destructive">Could not load the syllabus. Refresh to try again.</p>;
  }

  const setupUnits: SetupUnit[] = (units.data ?? []).map((u) => ({
    unitNo: u.unit_no,
    title: u.title,
    topics: [...u.syllabus_topics].sort((a, b) => a.name.localeCompare(b.name)),
  }));
  const initialConfidence = Object.fromEntries((confidence.data ?? []).map((c) => [c.topic_id, c.score]));

  return (
    <>
      <Link href={`/subjects/${subject.data.id}`} className="text-sm text-muted-foreground underline">
        ← {subject.data.code}
      </Link>
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Set up your plan</h1>
        <p className="text-sm text-muted-foreground">{subject.data.name}</p>
      </div>
      <SetupForm
        subjectId={subject.data.id}
        units={setupUnits}
        initialExamDate={exam.data?.exam_date ?? addDays(todayIST(), 21)}
        initialConfidence={initialConfidence}
      />
    </>
  );
}
