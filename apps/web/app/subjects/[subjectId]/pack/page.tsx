import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { SubjectPack, type PackPaper } from "@/components/pack/subject-pack";
import { notesByModule, paperLabels, type PackNote } from "@/lib/pack";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Subject pack · StudyPilot" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function PackPage({ params }: PageProps<"/subjects/[subjectId]/pack">) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-5 p-4 sm:p-6">
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading the subject pack…</p>}>
        <Pack params={params} />
      </Suspense>
    </main>
  );
}

type PaperRow = { id: string; year: number; exam_type: string; by_teacher: boolean; questions: { count: number }[] };

async function Pack({ params }: { params: Promise<{ subjectId: string }> }) {
  await connection();
  const { subjectId } = await params;
  if (!UUID.test(subjectId)) notFound();
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims?.sub) redirect(`/login?next=/subjects/${subjectId}/pack`);

  // RLS: notes and papers the student may read (own, or shared in their university).
  const [subject, units, notes, papers] = await Promise.all([
    supabase.from("subjects").select("id, code, name").eq("id", subjectId).maybeSingle(),
    supabase.from("syllabus_units").select("unit_no, title").eq("subject_id", subjectId).order("unit_no"),
    supabase.rpc("list_subject_notes", { p_subject_id: subjectId }),
    supabase
      .from("papers")
      .select("id, year, exam_type, by_teacher, questions(count)")
      .eq("subject_id", subjectId)
      .eq("status", "done")
      .order("year", { ascending: false })
      .order("exam_type")
      .order("created_at"),
  ]);
  if (!subject.data) notFound();
  const { modules, subject: subjectNotes } = notesByModule(
    (notes.data ?? []) as PackNote[],
    (units.data ?? []).map((u) => ({ unitNo: u.unit_no, title: u.title })),
  );
  const readable = ((papers.data ?? []) as PaperRow[]).filter((p) => (p.questions[0]?.count ?? 0) > 0);
  const labels = paperLabels(readable.map((p) => ({ year: p.year, examType: p.exam_type })));
  const paperList: PackPaper[] = readable.map((p, i) => ({ id: p.id, label: labels[i], byTeacher: p.by_teacher, questions: p.questions[0].count }));

  return (
    <>
      <Link href={`/subjects/${subject.data.id}`} className="text-sm text-muted-foreground underline">← {subject.data.code}</Link>
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Subject pack</h1>
        <p className="text-sm text-muted-foreground">{subject.data.code} · {subject.data.name}: notes for every module and the previous question papers, in one place.</p>
      </div>
      <SubjectPack subjectId={subject.data.id} modules={modules} subjectNotes={subjectNotes} papers={paperList} />
    </>
  );
}
