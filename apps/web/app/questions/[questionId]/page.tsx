import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { AskAi } from "@/components/ai/ask-ai";
import { ExplainQuestion } from "@/components/tutor/explain-question";
import { AnswerGuide } from "@/components/guide/answer-guide";
import { loadAiPrefs } from "@/lib/ai-features-server";
import { guideFor } from "@/lib/answer-guide";
import { FromYourNotes, type AnswerPage } from "@/components/study/from-your-notes";
import { TeacherBadge } from "@/components/teacher-badge";
import { loadPlanNotes, type PlanNotesState } from "@/lib/plan-notes-server";
import { createClient } from "@/lib/supabase/server";
import type { SupabaseClient } from "@supabase/supabase-js";

import { ExampleAnswers, type ExampleAnswer } from "./example-answers";

export const metadata = { title: "Question · StudyPilot" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function QuestionPage({ params }: PageProps<"/questions/[questionId]">) {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-5 p-4 sm:p-6">
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
        <Question params={params} />
      </Suspense>
    </main>
  );
}

type Row = {
  id: string;
  text: string;
  marks: number | null;
  q_no: string;
  part: string | null;
  topic_id: string | null;
  paper: { year: number; exam_type: string; by_teacher?: boolean; subject: { id: string; code: string } | { id: string; code: string }[] } | null;
  topic: { name: string } | { name: string }[] | null;
};

/** The pages of the chosen notes PDF that answer this question (best first), with their text. */
async function answerPagesFor(supabase: SupabaseClient, notes: PlanNotesState, questionId: string): Promise<AnswerPage[]> {
  if (notes.choice?.status !== "done") return [];
  const noteId = notes.choice.noteId;
  const { data: matches } = await supabase.rpc("note_pages_for_questions", { p_note: noteId, p_questions: [questionId] });
  const order = ((matches ?? []) as { page_no: number }[]).map((m) => m.page_no);
  if (order.length === 0) return [];
  const { data: rows } = await supabase.from("note_pages").select("page_no, text").eq("note_id", noteId).in("page_no", order);
  const text = new Map(((rows ?? []) as { page_no: number; text: string }[]).map((r) => [r.page_no, r.text]));
  return order.filter((n) => text.has(n)).map((n) => ({ pageNo: n, text: text.get(n)! }));
}

function first<T>(v: T | T[] | null | undefined): T | null {
  return Array.isArray(v) ? (v[0] ?? null) : (v ?? null);
}

async function Question({ params }: { params: Promise<{ questionId: string }> }) {
  await connection();
  const { questionId } = await params;
  if (!UUID.test(questionId)) notFound();
  const supabase = await createClient();
  const { data } = await supabase
    .from("questions")
    .select("id, text, marks, q_no, part, topic_id, paper:papers(year, exam_type, by_teacher, subject:subjects(id, code)), topic:syllabus_topics(name)")
    .eq("id", questionId)
    .maybeSingle();
  if (!data) notFound();
  const q = data as unknown as Row;
  const subject = first(q.paper?.subject);
  const topic = first(q.topic);

  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub ?? "";
  const [{ data: me }, { data: answers }, { data: myVotes }] = await Promise.all([
    supabase.from("profiles").select("role, banned_at").eq("id", userId).maybeSingle(),
    supabase.from("example_answers").select("id, body, upvotes, author_id, by_teacher, author:profiles(name)").eq("question_id", questionId),
    supabase.from("votes").select("target_id, value").eq("target_type", "answer"),
  ]);
  const voteOf = new Map((myVotes ?? []).map((v) => [v.target_id, v.value]));
  const list: ExampleAnswer[] = (answers ?? []).map((a) => ({
    id: a.id,
    body: a.body,
    upvotes: a.upvotes,
    author: first(a.author as { name: string | null } | { name: string | null }[] | null)?.name ?? "a class rep",
    my_vote: voteOf.get(a.id) ?? null,
    is_mine: a.author_id === userId,
    by_teacher: a.by_teacher ?? false,
  }));
  const canAdd = ["rep", "faculty", "admin"].includes(me?.role ?? "") && !me?.banned_at;
  const [ai, notes] = await Promise.all([
    loadAiPrefs(),
    subject && userId ? loadPlanNotes(supabase, userId, subject.id) : Promise.resolve<PlanNotesState | null>(null),
  ]);
  const notePages = notes ? await answerPagesFor(supabase, notes, q.id) : [];
  const readyNote = notes?.choice?.status === "done" ? notes.choice : null;
  const guide = guideFor(q.text, q.marks);

  return (
    <>
      {subject && <Link href={`/subjects/${subject.id}`} className="text-sm text-muted-foreground underline">← {subject.code}</Link>}
      <div className="space-y-1">
        <p className="text-xs text-muted-foreground">
          Q{q.q_no}{q.part ?? ""} · {q.marks ?? "?"} marks · {q.paper?.year} {q.paper?.exam_type}{topic && ` · ${topic.name}`}
        </p>
        {q.paper?.by_teacher && <TeacherBadge />}
        <h1 className="text-xl font-semibold">{q.text}</h1>
      </div>
      <AnswerGuide question={q.text} marks={q.marks} />
      {subject && notes && (
        <FromYourNotes
          subjectId={subject.id}
          question={q.text}
          note={notes.choice}
          pages={notePages}
          topicPages={q.topic_id ? (notes.pages.get(q.topic_id) ?? []) : []}
        >
          {ai.ai_features && readyNote && (
            <AskAi label="Write the answer from my notes" feature={{ kind: "notes-answer", body: { question_id: q.id, note_id: readyNote.noteId } }} />
          )}
        </FromYourNotes>
      )}
      {ai.ai_features && q.topic_id && topic && <ExplainQuestion questionId={q.id} />}
      {ai.ai_features && !q.topic_id && (
        <AskAi
          label="Write an example answer"
          feature={{ kind: "example-answer", body: { question_id: q.id, guide: guide.steps.join("; ") } }}
        />
      )}
      {!ai.ai_features && (
        <p className="text-xs text-muted-foreground">
          Want an exam answer and an explanation at your level? Choose an AI in <Link href="/settings" className="underline">Settings</Link>.
        </p>
      )}
      <ExampleAnswers questionId={q.id} initial={list} canAdd={canAdd} />
    </>
  );
}
