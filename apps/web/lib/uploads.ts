/**
 * Recent uploads: shared papers and notes, newest first. Pure helpers; the page reads the rows
 * under row-level security, so a student only ever gets what they may already see.
 */

export type UploadKind = "all" | "notes" | "papers";

export type PaperUpload = {
  kind: "paper";
  id: string;
  createdAt: string;
  subject: string;
  label: string;
  questions: number;
  uploader: string | null;
  byTeacher: boolean;
};

export type NoteUpload = {
  kind: "note";
  id: string;
  createdAt: string;
  subject: string;
  subjectId: string;
  title: string;
  filePath: string;
  covers: string;
  uploader: string | null;
  byTeacher: boolean;
};

export type Upload = PaperUpload | NoteUpload;

/** The ?kind= filter from the address bar. */
export function uploadKind(raw: string | string[] | undefined): UploadKind {
  return raw === "notes" || raw === "papers" ? raw : "all";
}

/** Papers and notes in one list, newest first, at most `limit`. */
export function mergeUploads(papers: PaperUpload[], notes: NoteUpload[], kind: UploadKind, limit = 60): Upload[] {
  const all: Upload[] = [...(kind === "notes" ? [] : papers), ...(kind === "papers" ? [] : notes)];
  return all.sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, limit);
}

/** What a note covers, in words: its topic, "Module 2" or "Whole subject". */
export function coversLabel(topic: string | null, unitNo: number | null): string {
  if (topic) return `Topic: ${topic}`;
  if (unitNo) return `Module ${unitNo}`;
  return "Whole subject";
}

/** "4 Dec 2026, 10:08 pm", in India time. */
export function uploadDate(iso: string): string {
  const at = new Date(iso);
  const day = at.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
  const time = at.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" });
  return `${day}, ${time.toLowerCase()}`;
}
