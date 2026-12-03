/**
 * Change request #22: a notes PDF chosen for a subject's plan, and which pages cover each topic.
 * Pure helpers; the database work is in plan-notes-server.ts and the components.
 */

export type PagesStatus = "none" | "queued" | "processing" | "done" | "failed";

export type PlanNoteOption = { id: string; title: string; byTeacher: boolean; mine: boolean };

export type PlanNote = {
  noteId: string;
  title: string;
  filePath: string;
  status: PagesStatus;
  pageCount: number | null;
};

export type PageRow = { page_no: number; topic_id: string | null };
export type PageFix = { topic_id: string; pages: number[] };

export const MAX_FIX_PAGES = 60;

/** [12, 13, 14, 15, 18] -> "12–15, 18". */
export function pageRanges(pages: number[]): string {
  const sorted = [...new Set(pages)].sort((a, b) => a - b);
  const parts: string[] = [];
  for (let i = 0; i < sorted.length; i++) {
    const start = sorted[i];
    while (i + 1 < sorted.length && sorted[i + 1] === sorted[i] + 1) i++;
    parts.push(start === sorted[i] ? String(start) : `${start}–${sorted[i]}`);
  }
  return parts.join(", ");
}

/** "pages 12–15" or "page 3". */
export function pagesLabel(pages: number[]): string {
  return `${new Set(pages).size === 1 ? "page" : "pages"} ${pageRanges(pages)}`;
}

/** What the student typed ("12-15, 18") -> page numbers, or a message saying what's wrong. */
export function parsePages(input: string, pageCount: number | null): number[] | string {
  const pages = new Set<number>();
  for (const part of input.split(",").map((p) => p.trim()).filter(Boolean)) {
    const m = /^(\d{1,4})(?:\s*[-–]\s*(\d{1,4}))?$/.exec(part);
    if (!m) return `“${part}” isn't a page or a range like 12-15.`;
    const from = Number(m[1]);
    const to = Number(m[2] ?? m[1]);
    if (from < 1 || to < from) return `“${part}” isn't a valid range.`;
    if (pageCount && to > pageCount) return `This PDF has ${pageCount} pages.`;
    for (let p = from; p <= to; p++) pages.add(p);
    if (pages.size > MAX_FIX_PAGES) return `At most ${MAX_FIX_PAGES} pages per topic.`;
  }
  if (pages.size === 0) return "Type the page numbers, e.g. 12-15, 18.";
  return [...pages].sort((a, b) => a - b);
}

/** topic id -> its pages; the student's own fixes win over the automatic matching. */
export function topicPages(rows: PageRow[], fixes: PageFix[]): Map<string, number[]> {
  const out = new Map<string, number[]>();
  for (const r of rows) {
    if (!r.topic_id) continue;
    out.set(r.topic_id, [...(out.get(r.topic_id) ?? []), r.page_no]);
  }
  for (const f of fixes) out.set(f.topic_id, [...f.pages].sort((a, b) => a - b));
  return out;
}

/** A signed PDF link that opens at a page (browsers' built-in PDF viewers follow #page=). */
export function pageHref(signedUrl: string, page: number): string {
  return `${signedUrl.split("#")[0]}#page=${page}`;
}

export function statusLine(note: PlanNote): string {
  switch (note.status) {
    case "done":
      return `Ready: ${note.pageCount ?? 0} pages matched to your topics.`;
    case "failed":
      return "We couldn't read this PDF. Try another one.";
    default:
      return "Reading your PDF page by page… this takes a minute or two. Refresh to see it.";
  }
}

/** question id -> the pages that likely answer it (best first). */
export function answerPages(rows: { question_id: string; page_no: number }[]): Map<string, number[]> {
  const out = new Map<string, number[]>();
  for (const r of rows) out.set(r.question_id, [...(out.get(r.question_id) ?? []), r.page_no]);
  return out;
}
