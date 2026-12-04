import { FileText, ScrollText } from "lucide-react";
import Link from "next/link";

import { OpenFile } from "@/components/pack/open-file";
import { TeacherBadge } from "@/components/teacher-badge";
import { uploadDate, type Upload, type UploadKind } from "@/lib/uploads";
import { cn } from "@/lib/utils";

const FILTERS: { kind: UploadKind; label: string }[] = [
  { kind: "all", label: "All" },
  { kind: "notes", label: "Notes" },
  { kind: "papers", label: "Question papers" },
];

function who(u: Upload): string {
  if (u.uploader) return u.uploader;
  return u.kind === "paper" ? "StudyPilot" : "a student";
}

/** Shared papers and notes, newest first, with a filter (everyone can see this list). */
export function UploadsFeed({ uploads, kind }: { uploads: Upload[]; kind: UploadKind }) {
  return (
    <div className="flex flex-col gap-4">
      <nav aria-label="Show" className="flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <Link
            key={f.kind}
            href={f.kind === "all" ? "/uploads" : `/uploads?kind=${f.kind}`}
            aria-current={f.kind === kind ? "page" : undefined}
            className={cn("rounded-full border px-3 py-1 text-sm", f.kind === kind ? "bg-foreground text-background" : "hover:bg-muted")}
          >
            {f.label}
          </Link>
        ))}
      </nav>
      {uploads.length === 0 ? (
        <p className="rounded-xl border border-dashed p-6 text-sm text-muted-foreground">Nothing shared yet. Uploads from your university show up here, newest first.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {uploads.map((u) => (
            <li key={`${u.kind}-${u.id}`} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4">
              <div className="flex min-w-0 items-start gap-3">
                {u.kind === "paper" ? <ScrollText className="mt-0.5 size-5 shrink-0 text-muted-foreground" aria-hidden /> : <FileText className="mt-0.5 size-5 shrink-0 text-muted-foreground" aria-hidden />}
                <div className="min-w-0 space-y-0.5">
                  <p className="flex flex-wrap items-center gap-2 font-medium">
                    {u.kind === "paper" ? `${u.subject} · ${u.label}` : u.title}
                    {u.byTeacher && <TeacherBadge />}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {u.kind === "paper" ? `Question paper · ${u.questions} questions` : `Notes · ${u.subject} · ${u.covers}`} · by {who(u)} · {uploadDate(u.createdAt)}
                  </p>
                </div>
              </div>
              {u.kind === "paper" ? (
                <Link href={`/papers/${u.id}`} className="rounded-lg border px-3 py-1.5 text-sm font-medium hover:bg-muted">View paper</Link>
              ) : (
                <OpenFile filePath={u.filePath} />
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
