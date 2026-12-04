import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { UploadsFeed } from "@/components/uploads/uploads-feed";
import { paperLabel } from "@/lib/pack";
import { createClient } from "@/lib/supabase/server";
import { coversLabel, mergeUploads, uploadKind, type NoteUpload, type PaperUpload } from "@/lib/uploads";

export const metadata = { title: "Uploads · StudyPilot" };

export default function UploadsPage({ searchParams }: PageProps<"/uploads">) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-5 p-4 sm:p-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Uploads</h1>
        <p className="text-sm text-muted-foreground">Question papers and notes shared in your university, newest first. A new upload shows here about a minute after it is uploaded, once it has been read.</p>
      </div>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading uploads…</p>}>
        <Feed searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

type One<T> = T | T[] | null;
const first = <T,>(v: One<T>): T | null => (Array.isArray(v) ? (v[0] ?? null) : v);

type PaperRow = {
  id: string; created_at: string; year: number; exam_type: string; by_teacher: boolean;
  subject: One<{ code: string }>; uploader: One<{ name: string | null }>; questions: { count: number }[];
};
type NoteRow = {
  id: string; created_at: string; title: string; file_path: string; subject_id: string; by_teacher: boolean;
  subject: One<{ code: string }>; uploader: One<{ name: string | null }>;
  topic: One<{ name: string }>; unit: One<{ unit_no: number }>;
};

async function Feed({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  const kind = uploadKind((await searchParams).kind);
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims?.sub) redirect("/login?next=/uploads");

  // RLS: shared items in the student's university, and their own. Only finished ones are listed.
  // Every link names its column (e.g. profiles!uploader_id): plan_note_fixes also links notes to
  // profiles and topics, and an ambiguous link makes the whole query fail.
  const [papers, notes] = await Promise.all([
    kind === "notes" ? Promise.resolve({ data: [] }) : supabase
      .from("papers")
      .select("id, created_at, year, exam_type, by_teacher, subject:subjects!subject_id(code), uploader:profiles!uploader_id(name), questions(count)")
      .eq("status", "done").order("created_at", { ascending: false }).limit(60),
    kind === "papers" ? Promise.resolve({ data: [] }) : supabase
      .from("notes")
      .select("id, created_at, title, file_path, subject_id, by_teacher, subject:subjects!subject_id(code), uploader:profiles!uploader_id(name), topic:syllabus_topics!topic_id(name), unit:syllabus_units!unit_id(unit_no)")
      .eq("status", "done").order("created_at", { ascending: false }).limit(60),
  ]);
  const paperList: PaperUpload[] = ((papers.data ?? []) as PaperRow[]).map((p) => ({
    kind: "paper", id: p.id, createdAt: p.created_at, subject: first(p.subject)?.code ?? "", label: paperLabel(p.year, p.exam_type),
    questions: p.questions[0]?.count ?? 0, uploader: first(p.uploader)?.name ?? null, byTeacher: p.by_teacher,
  }));
  const noteList: NoteUpload[] = ((notes.data ?? []) as NoteRow[]).map((n) => ({
    kind: "note", id: n.id, createdAt: n.created_at, subject: first(n.subject)?.code ?? "", subjectId: n.subject_id, title: n.title,
    filePath: n.file_path, covers: coversLabel(first(n.topic)?.name ?? null, first(n.unit)?.unit_no ?? null),
    uploader: first(n.uploader)?.name ?? null, byTeacher: n.by_teacher,
  }));
  return <UploadsFeed uploads={mergeUploads(paperList, noteList, kind)} kind={kind} />;
}
