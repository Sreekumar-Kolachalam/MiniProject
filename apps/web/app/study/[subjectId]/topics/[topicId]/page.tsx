import { BookOpen, CalendarDays, MessageCircle, Settings2, TrendingDown, TrendingUp } from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { AskAi } from "@/components/ai/ask-ai";
import { unitTagClass } from "@/components/analysis/repeated-questions";
import { CheckYourself } from "@/components/learner/check-yourself";
import { FixPages } from "@/components/study/fix-pages";
import { OpenPages } from "@/components/study/open-pages";
import { ExplainQuestion } from "@/components/tutor/explain-question";
import { guideFor } from "@/lib/answer-guide";
import { getAnalysis } from "@/lib/ai";
import { loadAiPrefs } from "@/lib/ai-features-server";
import type { Analysis } from "@/lib/analysis";
import { difficultyLine, getProfile, paceLine, percent, type LearnerProfile } from "@/lib/learner";
import { KIND_LABEL, minutesLabel } from "@/lib/plan";
import { answerPages, type PlanNote } from "@/lib/plan-notes";
import { loadPlanNotes, type PlanNotesState } from "@/lib/plan-notes-server";
import { likelyQuestions, shortDay, type PastQuestion } from "@/lib/study";
import { loadStudy } from "@/lib/study-server";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

export const metadata = { title: "Topic · StudyPilot" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** One topic: why it matters, the questions past papers ask on it, and when it's in your plan (#9). */
export default function TopicStudyPage({ params }: PageProps<"/study/[subjectId]/topics/[topicId]">) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 p-4 sm:p-6">
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading the topic…</p>}>
        <Topic params={params} />
      </Suspense>
    </main>
  );
}

type QuestionRow = { id: string; text: string; marks: number | null; paper: { year: number; exam_type: string } | { year: number; exam_type: string }[] | null };

async function Topic({ params }: { params: Promise<{ subjectId: string; topicId: string }> }) {
  await connection();
  const { subjectId, topicId } = await params;
  if (!UUID.test(subjectId) || !UUID.test(topicId)) notFound();
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;
  if (!userId) redirect(`/login?next=/study/${subjectId}/topics/${topicId}`);

  const [{ data: topic }, { data: qs }, { data: session }, study, ai, notes] = await Promise.all([
    supabase.from("syllabus_topics").select("id, name, unit:syllabus_units(unit_no, title, subject_id, subject:subjects(code, name))").eq("id", topicId).maybeSingle(),
    supabase.from("questions").select("id, text, marks, paper:papers(year, exam_type)").eq("topic_id", topicId).limit(200),
    supabase.auth.getSession(),
    loadStudy(supabase, userId),
    loadAiPrefs(),
    loadPlanNotes(supabase, userId, subjectId),
  ]);
  const unit = topic ? (Array.isArray(topic.unit) ? topic.unit[0] : topic.unit) : null;
  if (!topic || !unit || unit.subject_id !== subjectId) notFound();
  const subject = Array.isArray(unit.subject) ? unit.subject[0] : unit.subject;

  const token = session.session?.access_token ?? "";
  const [analysis, learner] = await Promise.all([
    getAnalysis(token, subjectId).catch((): Analysis | null => null), // still show questions and the plan
    getProfile(token, subjectId).catch((): LearnerProfile | null => null),
  ]);
  const progress = learner?.topics.find((t) => t.topic_id === topicId) ?? null;
  const stats = analysis?.topics.find((t) => t.topic_id === topicId);
  const papers = analysis?.basis.papers ?? 0;
  const questions: PastQuestion[] = ((qs ?? []) as QuestionRow[]).map((q) => {
    const paper = Array.isArray(q.paper) ? q.paper[0] : q.paper;
    return { id: q.id, text: q.text, marks: q.marks, year: paper?.year ?? 0, examType: paper?.exam_type ?? "" };
  });
  const likely = likelyQuestions(questions, (analysis?.repeats ?? []).filter((r) => r.topic_id === topicId));
  const ready = notes.choice?.status === "done" ? notes.choice : null;
  const answers = ready && likely.length
    ? answerPages(
        ((await supabase.rpc("note_pages_for_questions", { p_note: ready.noteId, p_questions: likely.slice(0, 50).map((l) => l.question.id) })).data ?? []) as { question_id: string; page_no: number }[],
      )
    : new Map<string, number[]>();
  const sessions = (study?.items.find((i) => i.subject.id === subjectId)?.tasks ?? []).filter((t) => t.topicId === topicId);

  return (
    <>
      <Link href={`/study/${subjectId}`} className="text-sm text-muted-foreground underline">← {subject?.code ?? "Your plan"}</Link>
      <header className="space-y-2">
        <span className={cn("inline-block rounded-full px-2 py-0.5 text-xs font-medium", unitTagClass(unit.unit_no))}>Module {unit.unit_no} · {unit.title}</span>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{topic.name}</h1>
      </header>

      <section aria-labelledby="why-title" className="grid gap-3 sm:grid-cols-3">
        <h2 id="why-title" className="sr-only">Why it matters</h2>
        <Stat label="Marks per paper" value={stats ? String(stats.marks_per_paper) : "–"} hint={papers ? `average over ${papers} papers` : "no past papers yet"} />
        <Stat label="Asked in" value={stats ? `${stats.papers}/${papers}` : "–"} hint="past papers" />
        <Stat
          label="Trend"
          value={stats?.trend === "rising" ? "Rising" : stats?.trend === "falling" ? "Falling" : stats ? "Steady" : "–"}
          hint="lately"
          icon={stats?.trend === "rising" ? <TrendingUp className="size-4" aria-hidden /> : stats?.trend === "falling" ? <TrendingDown className="size-4" aria-hidden /> : null}
        />
      </section>

      <YourProgress
        mastery={progress?.mastery ?? null}
        level={progress?.level_label ?? null}
        sessions={progress?.sessions ?? 0}
        lines={[learner ? paceLine(learner.pace) : null, difficultyLine(learner?.difficulty[topicId])]}
      />

      <InYourNotes subjectId={subjectId} topicId={topicId} notes={notes} />

      <section aria-labelledby="q-title" className="flex flex-col gap-3">
        <div>
          <h2 id="q-title" className="text-lg font-semibold">Questions asked on this topic</h2>
          <p className="text-sm text-muted-foreground">From previous papers, most likely first. Practise these.</p>
          {!ai.ai_features && likely.length > 0 && (
            <p className="mt-1 inline-flex items-center gap-1.5 text-xs text-muted-foreground">
              <Settings2 className="size-3.5" aria-hidden />
              Want an exam answer and an explanation for each question? Choose an AI in <Link href="/settings" className="underline">Settings</Link>.
            </p>
          )}
        </div>
        {likely.length === 0 ? (
          <p className="rounded-xl border border-dashed p-6 text-sm text-muted-foreground">
            No past-paper questions on this topic yet. They appear as papers are uploaded.
          </p>
        ) : (
          <ol className="flex flex-col gap-3">
            {likely.map(({ question: q, timesAsked, years }) => (
              <li key={q.id} className="flex flex-col gap-2 rounded-xl border bg-card p-4">
                <div className="flex flex-wrap items-center gap-1.5">
                  {timesAsked > 1 && <span className="rounded-full bg-foreground px-2 py-0.5 text-xs font-semibold text-background">Asked {timesAsked}×</span>}
                  {q.marks && <span className="rounded-full border px-2 py-0.5 text-xs">{q.marks} marks</span>}
                  {years.map((y) => <span key={y} className="rounded-full border px-2 py-0.5 text-xs text-muted-foreground">{y}</span>)}
                </div>
                <Link href={`/questions/${q.id}`} className="font-medium leading-snug hover:underline">{q.text}</Link>
                <ol aria-label="How to answer" className="flex flex-wrap gap-x-1.5 gap-y-1 text-xs text-muted-foreground">
                  {guideFor(q.text, q.marks).steps.map((step, i) => (
                    <li key={step} className="inline-flex items-center gap-1">
                      <span className="flex size-4 items-center justify-center rounded-full bg-muted text-[10px] font-semibold text-foreground">{i + 1}</span>
                      {step}
                    </li>
                  ))}
                </ol>
                {ready && answers.get(q.id) && (
                  <OpenPages filePath={ready.filePath} pages={answers.get(q.id)!} prefix="Answer likely on" compact />
                )}
                {ai.ai_features && ready && (
                  <AskAi label="Write the answer from my notes" feature={{ kind: "notes-answer", body: { question_id: q.id, note_id: ready.noteId } }} />
                )}
                {ai.ai_features && <ExplainQuestion questionId={q.id} />}
              </li>
            ))}
          </ol>
        )}
      </section>

      <CheckYourself
        topicId={topicId}
        questions={likely.slice(0, 3).map(({ question: q }) => ({ id: q.id, text: q.text, marks: q.marks }))}
      />

      <section aria-labelledby="when-title" className="flex flex-col gap-2">
        <h2 id="when-title" className="text-lg font-semibold">When it&apos;s in your plan</h2>
        {sessions.length === 0 ? (
          <p className="text-sm text-muted-foreground">Not in your plan. <Link href={`/study/${subjectId}/setup`} className="underline">Change your plan</Link> if you want it.</p>
        ) : (
          <ul className="flex flex-col gap-1.5 text-sm">
            {sessions.map((s) => (
              <li key={s.id} className={cn("flex items-center gap-2", s.done && "text-muted-foreground line-through")}>
                <CalendarDays className="size-4 shrink-0" aria-hidden />
                {shortDay(s.date)} · {KIND_LABEL[s.kind]} · {minutesLabel(s.minutes)}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-label="More help" className="flex flex-col gap-3">
        <Link href={`/subjects/${subjectId}/notes?topic=${topicId}`} className="inline-flex w-fit items-center gap-2 rounded-lg border px-3 py-2 text-sm hover:bg-muted">
          <BookOpen className="size-4" aria-hidden /> Notes on this topic
        </Link>
        <Link href={`/tutor?subject=${subjectId}&topic=${topicId}`} className="inline-flex w-fit items-center gap-2 rounded-lg border px-3 py-2 text-sm hover:bg-muted">
          <MessageCircle className="size-4" aria-hidden /> Ask the AI tutor about this topic
        </Link>
        {ai.ai_features && <AskAi label={`Explain “${topic.name}” simply`} feature={{ kind: "topic", body: { topic_id: topicId } }} />}
      </section>
    </>
  );
}

/** Change request #22: the pages of the student's chosen notes PDF that cover this topic. */
function InYourNotes({ subjectId, topicId, notes }: { subjectId: string; topicId: string; notes: PlanNotesState }) {
  const choice: PlanNote | null = notes.choice;
  if (!choice) {
    return (
      <p className="text-sm text-muted-foreground">
        Tip: <Link href={`/study/${subjectId}`} className="underline">pick a notes PDF for your plan</Link> to see which pages cover this topic.
      </p>
    );
  }
  const pages = notes.pages.get(topicId) ?? [];
  return (
    <section aria-labelledby="notes-title" className="flex flex-col gap-2 rounded-xl border bg-card p-4">
      <h2 id="notes-title" className="text-sm font-medium text-muted-foreground">In your notes · {choice.title}</h2>
      {choice.status !== "done" ? (
        <p className="text-sm">{choice.status === "failed" ? "We couldn't read this PDF." : "Still reading your PDF. Check back in a minute."}</p>
      ) : (
        <>
          {pages.length > 0 ? (
            <OpenPages filePath={choice.filePath} pages={pages} />
          ) : (
            <p className="text-sm">Not in your notes. Use another source for this topic, or add the pages if you know them.</p>
          )}
          <FixPages
            noteId={choice.noteId}
            topicId={topicId}
            current={pages}
            pageCount={choice.pageCount}
            fixed={notes.fixes.some((f) => f.topic_id === topicId)}
          />
        </>
      )}
    </section>
  );
}

/** How well the student knows this topic, from their check-ins and quick checks (#13). */
function YourProgress({ mastery, level, sessions, lines }: { mastery: number | null; level: string | null; sessions: number; lines: (string | null)[] }) {
  const notes = lines.filter((l): l is string => Boolean(l));
  return (
    <section aria-labelledby="progress-title" className="flex flex-col gap-2 rounded-xl border bg-card p-4">
      <h2 id="progress-title" className="text-sm font-medium text-muted-foreground">Your progress on this topic</h2>
      {mastery === null ? (
        <p className="text-sm">Not known yet. Tick its study sessions and say how it went, or use “Check yourself” below.</p>
      ) : (
        <>
          <div className="flex items-baseline gap-3">
            <p className="text-2xl font-semibold">{percent(mastery)}</p>
            <p className="text-sm font-medium">{level}</p>
            {sessions > 0 && <p className="text-xs text-muted-foreground">{sessions} session{sessions === 1 ? "" : "s"} checked in</p>}
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-muted" aria-hidden>
            <div className="h-full rounded-full bg-foreground" style={{ width: percent(mastery) }} />
          </div>
        </>
      )}
      {notes.map((n) => <p key={n} className="text-xs text-muted-foreground">{n}</p>)}
    </section>
  );
}

function Stat({ label, value, hint, icon }: { label: string; value: string; hint: string; icon?: React.ReactNode }) {
  return (
    <div className="rounded-xl border bg-card p-4">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 inline-flex items-center gap-1.5 text-2xl font-semibold">{icon}{value}</p>
      <p className="text-xs text-muted-foreground">{hint}</p>
    </div>
  );
}
