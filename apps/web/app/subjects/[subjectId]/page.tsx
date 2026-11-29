import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { TopicHeatmap } from "@/components/analysis/topic-heatmap";
import { AnswerGuide } from "@/components/guide/answer-guide";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getAnalysis } from "@/lib/ai";
import { trendLists, type Analysis } from "@/lib/analysis";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Subject · StudyPilot" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function SubjectPage({ params }: PageProps<"/subjects/[subjectId]">) {
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 p-4 sm:p-6">
      <Link href="/dashboard" className="text-sm text-muted-foreground underline">
        ← Your subjects
      </Link>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Analysing past papers…</p>}>
        <SubjectContent params={params} />
      </Suspense>
    </main>
  );
}

async function SubjectContent({ params }: { params: Promise<{ subjectId: string }> }) {
  await connection();
  const { subjectId } = await params;
  if (!UUID.test(subjectId)) notFound();
  const supabase = await createClient();
  const { data: subject } = await supabase
    .from("subjects")
    .select("id, code, name")
    .eq("id", subjectId)
    .maybeSingle();
  if (!subject) notFound();

  const { data: session } = await supabase.auth.getSession();
  let analysis: Analysis | null = null;
  let failed = false;
  try {
    analysis = await getAnalysis(session.session?.access_token ?? "", subjectId);
  } catch {
    failed = true;
  }

  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1">
          <p className="font-mono text-sm text-muted-foreground">{subject.code}</p>
          <h1 className="text-2xl font-semibold tracking-tight">{subject.name}</h1>
          {analysis && (
            <p className="text-sm text-muted-foreground">
              {analysis.pool.message}
              {analysis.pool.approximate && (
                <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-900">
                  approximate
                </span>
              )}
            </p>
          )}
        </div>
        <div className="flex gap-2">
          <Link href={`/subjects/${subject.id}/setup`} className={buttonVariants({ size: "lg" })}>
            Make my study plan
          </Link>
          <Link
            href={`/subjects/${subject.id}/notes`}
            className={buttonVariants({ size: "lg", variant: "outline" })}
          >
            Notes
          </Link>
          <Link
            href={`/subjects/${subject.id}/upload`}
            className={buttonVariants({ size: "lg", variant: "outline" })}
          >
            Upload a paper
          </Link>
        </div>
      </header>

      {failed && (
        <p role="alert" className="text-sm text-destructive">
          Couldn&apos;t load the analysis right now. You can still make a plan from the syllabus.
        </p>
      )}
      {analysis && analysis.basis.papers === 0 && <SyllabusOnly subjectId={subject.id} />}
      {analysis && analysis.basis.papers > 0 && <AnalysisSections analysis={analysis} />}
    </>
  );
}

function SyllabusOnly({ subjectId }: { subjectId: string }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>No past papers yet</CardTitle>
        <CardDescription>
          Your plan will use the syllabus only, with every topic treated equally. Upload a past paper
          and we&apos;ll show which topics come up most.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Link href={`/subjects/${subjectId}/upload`} className={buttonVariants({ variant: "outline" })}>
          Upload a paper
        </Link>
      </CardContent>
    </Card>
  );
}

function AnalysisSections({ analysis }: { analysis: Analysis }) {
  const { rising, falling } = trendLists(analysis.topics);
  return (
    <>
      <section aria-labelledby="heatmap-title" className="flex flex-col gap-3">
        <h2 id="heatmap-title" className="text-lg font-semibold">
          Which topics carry the marks
        </h2>
        <TopicHeatmap analysis={analysis} />
      </section>

      <section aria-labelledby="repeats-title" className="flex flex-col gap-3">
        <h2 id="repeats-title" className="text-lg font-semibold">
          Most repeated questions
        </h2>
        {analysis.repeats.length === 0 ? (
          <p className="text-sm text-muted-foreground">No question has been repeated yet.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {analysis.repeats.slice(0, 10).map((r) => (
              <li key={r.text} className="rounded-lg border p-3 text-sm">
                <p>{r.text}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Asked {r.times_asked} times · {r.years.join(", ")}
                </p>
                <AnswerGuide question={r.text} marks={null} compact />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="trends-title" className="grid gap-3 sm:grid-cols-2">
        <h2 id="trends-title" className="text-lg font-semibold sm:col-span-2">
          Trends
        </h2>
        <TrendList title="Asked more lately ↑" topics={rising.map((t) => t.name)} />
        <TrendList title="Asked less lately ↓" topics={falling.map((t) => t.name)} />
      </section>
    </>
  );
}

function TrendList({ title, topics }: { title: string; topics: string[] }) {
  return (
    <div className="rounded-lg border p-3 text-sm">
      <p className="font-medium">{title}</p>
      {topics.length ? (
        <ul className="mt-1 list-disc pl-5 text-muted-foreground">
          {topics.slice(0, 6).map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
      ) : (
        <p className="mt-1 text-muted-foreground">Nothing clear yet (needs 4+ papers).</p>
      )}
    </div>
  );
}
