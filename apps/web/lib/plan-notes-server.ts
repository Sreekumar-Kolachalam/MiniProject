import type { SupabaseClient } from "@supabase/supabase-js";

import { topicPages, type PageFix, type PageRow, type PagesStatus, type PlanNote, type PlanNoteOption } from "./plan-notes";

type NoteRow = {
  id: string;
  title: string;
  file_path: string;
  uploader_id: string | null;
  by_teacher: boolean | null;
  pages_status: PagesStatus;
  page_count: number | null;
};
type ChoiceRow = { note: NoteRow | NoteRow[] | null };

export type PlanNotesState = {
  choice: PlanNote | null;
  options: PlanNoteOption[];
  /** topic id -> pages, only once the chosen PDF is ready */
  pages: Map<string, number[]>;
  fixes: PageFix[];
};

/**
 * Change request #22: the PDF a student chose for this subject's plan, the PDFs they could
 * choose (RLS: their own and shared ones in their university; PDFs that didn't fail), and the
 * pages of each topic in the chosen one.
 */
export async function loadPlanNotes(supabase: SupabaseClient, userId: string, subjectId: string): Promise<PlanNotesState> {
  const [choiceRes, optionsRes] = await Promise.all([
    supabase
      .from("plan_notes")
      .select("note:notes(id, title, file_path, uploader_id, by_teacher, pages_status, page_count)")
      .eq("user_id", userId)
      .eq("subject_id", subjectId)
      .maybeSingle(),
    supabase
      .from("notes")
      .select("id, title, uploader_id, by_teacher")
      .eq("subject_id", subjectId)
      .neq("status", "failed")
      .like("file_path", "%.pdf")
      .order("by_teacher", { ascending: false })
      .order("upvotes", { ascending: false })
      .limit(100),
  ]);
  const raw = (choiceRes.data as ChoiceRow | null)?.note ?? null;
  const note = Array.isArray(raw) ? (raw[0] ?? null) : raw;
  const choice: PlanNote | null = note
    ? { noteId: note.id, title: note.title, filePath: note.file_path, status: note.pages_status, pageCount: note.page_count }
    : null;
  const options = ((optionsRes.data ?? []) as Pick<NoteRow, "id" | "title" | "uploader_id" | "by_teacher">[]).map((n) => ({
    id: n.id,
    title: n.title,
    byTeacher: Boolean(n.by_teacher),
    mine: n.uploader_id === userId,
  }));
  if (!choice || choice.status !== "done") return { choice, options, pages: new Map(), fixes: [] };

  const [rowsRes, fixesRes] = await Promise.all([
    supabase.from("note_pages").select("page_no, topic_id").eq("note_id", choice.noteId).order("page_no").limit(1000),
    supabase.from("plan_note_fixes").select("topic_id, pages").eq("user_id", userId).eq("note_id", choice.noteId),
  ]);
  const fixes = (fixesRes.data ?? []) as PageFix[];
  return { choice, options, pages: topicPages((rowsRes.data ?? []) as PageRow[], fixes), fixes };
}
