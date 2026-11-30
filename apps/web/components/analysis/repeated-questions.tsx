import { ChevronRight } from "lucide-react";
import Link from "next/link";

import { guideFor } from "@/lib/answer-guide";
import { latestQuestionId, type Analysis, type Repeat } from "@/lib/analysis";
import { cn } from "@/lib/utils";

/** One colour per unit so the same unit is easy to spot (both themes). */
const UNIT_TAG = [
  "bg-sky-100 text-sky-900 dark:bg-sky-950 dark:text-sky-200",
  "bg-violet-100 text-violet-900 dark:bg-violet-950 dark:text-violet-200",
  "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
  "bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200",
  "bg-rose-100 text-rose-900 dark:bg-rose-950 dark:text-rose-200",
];

export function unitTagClass(unitNo: number): string {
  return UNIT_TAG[(Math.max(1, unitNo) - 1) % UNIT_TAG.length];
}

/** Stronger badge for questions asked more often. */
export function repeatBadgeClass(times: number): string {
  if (times >= 3) return "bg-foreground text-background";
  return "border-2 border-foreground/70 text-foreground";
}

/** "Most repeated questions" as attractive, scannable cards (change request #3). */
export function RepeatedQuestions({ analysis, limit = 10 }: { analysis: Analysis; limit?: number }) {
  const topics = new Map(analysis.topics.map((t) => [t.topic_id, t]));
  return (
    <ol className="flex flex-col gap-3">
      {analysis.repeats.slice(0, limit).map((r) => (
        <RepeatCard key={r.text} repeat={r} topic={r.topic_id ? topics.get(r.topic_id) : undefined} />
      ))}
    </ol>
  );
}

function RepeatCard({ repeat: r, topic }: { repeat: Repeat; topic?: Analysis["topics"][number] }) {
  const steps = guideFor(r.text, null).steps;
  const questionId = latestQuestionId(r);
  return (
    <li className="flex gap-4 rounded-xl border bg-card p-4 transition-colors hover:border-foreground/25">
      <div
        className={cn("flex size-14 shrink-0 flex-col items-center justify-center rounded-xl leading-none", repeatBadgeClass(r.times_asked))}
        aria-label={`Asked ${r.times_asked} times`}
      >
        <span className="text-xl font-bold">{r.times_asked}×</span>
        <span className="mt-0.5 text-[10px] uppercase tracking-wide opacity-80">asked</span>
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {topic && (
            <span className={cn("rounded-full px-2 py-0.5 text-xs font-medium", unitTagClass(topic.unit_no))}>
              U{topic.unit_no} · {topic.name}
            </span>
          )}
          {r.years.map((y) => (
            <span key={y} className="rounded-full border px-2 py-0.5 text-xs text-muted-foreground">{y}</span>
          ))}
        </div>
        {questionId ? (
          <Link href={`/questions/${questionId}`} className="group inline-flex items-start gap-1 font-medium leading-snug hover:underline">
            <span>{r.text}</span>
            <ChevronRight className="mt-0.5 size-4 shrink-0 opacity-50 transition-transform group-hover:translate-x-0.5" aria-hidden />
          </Link>
        ) : (
          <p className="font-medium leading-snug">{r.text}</p>
        )}
        <ol aria-label="How to answer" className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-muted-foreground">
          {steps.map((step, i) => (
            <li key={step} className="inline-flex items-center gap-1">
              <span className="flex size-4 items-center justify-center rounded-full bg-muted text-[10px] font-semibold text-foreground">{i + 1}</span>
              {step}
            </li>
          ))}
        </ol>
      </div>
    </li>
  );
}
