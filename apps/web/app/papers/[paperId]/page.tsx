import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { PaperView } from "@/components/pack/paper-view";
import { PrintButton } from "@/components/pack/print-button";
import { TeacherBadge } from "@/components/teacher-badge";
import { paperLabel, paperSections, type PaperQuestion } from "@/lib/pack";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Question paper · StudyPilot" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function PaperPage({ params }: PageProps<"/papers/[paperId]">) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-5 p-4 sm:p-6">
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading the paper…</p>}>
        <Paper params={params} />
      </Suspense>
    </main>
  );
}

type Subject = { id: string; code: string; name: string };

async function Paper({ params }: { params: Promise<{ paperId: string }> }) {
  await connection();
  const { paperId } = await params;
  if (!UUID.test(paperId)) notFound();
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims?.sub) redirect(`/login?next=/papers/${paperId}`);

  // RLS: only papers the student may read (own, or shared in their university), and their questions.
  const [{ data: paper }, { data: questions }] = await Promise.all([
    supabase.from("papers").select("id, year, exam_type, by_teacher, subject:subjects(id, code, name)").eq("id", paperId).maybeSingle(),
    supabase.from("questions").select("id, q_no, part, text, marks, module_no").eq("paper_id", paperId).limit(200),
  ]);
  if (!paper) notFound();
  const subject = (Array.isArray(paper.subject) ? paper.subject[0] : paper.subject) as Subject | null;
  const modules = paperSections(((questions ?? []) as PaperQuestion[]).map((q) => ({ ...q, marks: q.marks === null ? null : Number(q.marks) })));

  return (
    <>
      {subject && <Link href={`/subjects/${subject.id}/pack`} className="text-sm text-muted-foreground underline print:hidden">← {subject.code} subject pack</Link>}
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <p className="text-sm text-muted-foreground">{subject ? `${subject.code} · ${subject.name}` : "Question paper"}</p>
          <h1 className="text-2xl font-semibold tracking-tight">{paperLabel(paper.year, paper.exam_type)}</h1>
          <p className="text-sm text-muted-foreground">Answer one full question from each module. Tap a question for how to answer it.</p>
          {paper.by_teacher && <TeacherBadge />}
        </div>
        <PrintButton />
      </header>
      <PaperView modules={modules} />
      <p className="text-xs text-muted-foreground print:hidden">Rebuilt from the paper&apos;s questions as StudyPilot read them; a scanned paper may have small reading mistakes.</p>
    </>
  );
}
