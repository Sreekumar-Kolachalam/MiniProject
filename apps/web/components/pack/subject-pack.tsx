import { FileText, ScrollText } from "lucide-react";
import Link from "next/link";

import { TeacherBadge } from "@/components/teacher-badge";
import { type ModuleNotes, type PackNote } from "@/lib/pack";

import { OpenFile } from "./open-file";

export type PackPaper = { id: string; label: string; questions: number; byTeacher: boolean };

function NoteRow({ note }: { note: PackNote }) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3">
      <div className="min-w-0 space-y-0.5">
        <p className="flex flex-wrap items-center gap-2 font-medium">
          <FileText className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          {note.title}
          {note.by_teacher && <TeacherBadge />}
        </p>
        <p className="text-xs text-muted-foreground">
          {note.covers === "topic" ? `Topic: ${note.topic_name}` : note.covers === "module" ? "Whole module" : "Whole subject"}
          {" · "}
          {note.is_mine ? "yours" : `by ${note.contributor}`}
          {!note.by_teacher && ` · ${note.score} votes`}
        </p>
      </div>
      <OpenFile filePath={note.file_path} />
    </li>
  );
}

/** Change request #19: a subject's notes, module by module, and its past papers. */
export function SubjectPack({
  subjectId,
  modules,
  subjectNotes,
  papers,
}: {
  subjectId: string;
  modules: ModuleNotes[];
  subjectNotes: PackNote[];
  papers: PackPaper[];
}) {
  const share = `/subjects/${subjectId}/notes?tab=share`;
  return (
    <>
      <section aria-labelledby="pack-notes" className="flex flex-col gap-4">
        <div>
          <h2 id="pack-notes" className="text-lg font-semibold">Notes, module by module</h2>
          <p className="text-sm text-muted-foreground">Teachers&apos; notes first, then the best voted. Each file downloads only when you open it.</p>
        </div>
        {modules.map((m) => (
          <section key={m.unitNo} aria-label={`Module ${m.unitNo}`} className="flex flex-col gap-2 rounded-xl border bg-card p-4">
            <h3 className="font-medium">Module {m.unitNo}: {m.title}</h3>
            {m.notes.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No notes for this module yet. <Link href={share} className="underline">Share yours</Link>.
              </p>
            ) : (
              <ul className="flex flex-col gap-2">{m.notes.map((n) => <NoteRow key={n.id} note={n} />)}</ul>
            )}
          </section>
        ))}
        {subjectNotes.length > 0 && (
          <section aria-label="Whole subject" className="flex flex-col gap-2 rounded-xl border bg-card p-4">
            <h3 className="font-medium">All modules (whole subject)</h3>
            <ul className="flex flex-col gap-2">{subjectNotes.map((n) => <NoteRow key={n.id} note={n} />)}</ul>
          </section>
        )}
      </section>

      <section aria-labelledby="pack-papers" className="flex flex-col gap-3">
        <div>
          <h2 id="pack-papers" className="text-lg font-semibold">Previous question papers</h2>
          <p className="text-sm text-muted-foreground">Each paper as it was set, module by module. Open one to read, print or save it as a PDF.</p>
        </div>
        {papers.length === 0 ? (
          <p className="rounded-xl border border-dashed p-6 text-sm text-muted-foreground">
            No question papers for this subject yet. <Link href={`/subjects/${subjectId}/upload`} className="underline">Upload one</Link>.
          </p>
        ) : (
          <ul className="grid gap-2 sm:grid-cols-2">
            {papers.map((p) => (
              <li key={p.id}>
                <Link href={`/papers/${p.id}`} className="flex items-center gap-3 rounded-xl border p-4 hover:bg-muted">
                  <ScrollText className="size-5 shrink-0 text-muted-foreground" aria-hidden />
                  <span className="flex flex-col">
                    <span className="font-medium">{p.label}</span>
                    <span className="text-xs text-muted-foreground">{p.questions} questions</span>
                  </span>
                  {p.byTeacher && <TeacherBadge className="ml-auto" />}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
