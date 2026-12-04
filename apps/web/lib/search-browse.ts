/**
 * Search with an empty box but a subject chosen: list what the subject has (questions, notes,
 * syllabus topics), narrowed by module and type. Read as the student, so row-level security
 * keeps it to what they may see. Same result shape as the word search. Every link names its
 * column (e.g. syllabus_topics!topic_id): plan_note_fixes also links notes to topics, and an
 * ambiguous link makes the whole query fail.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import type { SearchResult } from "./ai";
import { paperLabel } from "./pack";

type One<T> = T | T[] | null;
const first = <T,>(v: One<T>): T | null => (Array.isArray(v) ? (v[0] ?? null) : v);

export type BrowseFilters = { subject: string; unit?: number; type: string };

export type QuestionRow = {
  id: string; text: string; module_no: number | null; topic: One<{ name: string }>;
  paper: One<{ year: number; exam_type: string; subject_id: string; subject: One<{ code: string }> }>;
};
export type NoteRow = {
  id: string; title: string; subject_id: string; upvotes: number;
  unit: One<{ unit_no: number }>; topic: One<{ name: string }>; subject: One<{ code: string }>;
};
export type TopicRow = { id: string; name: string; unit: One<{ unit_no: number; subject_id: string; subject: One<{ code: string }> }> };

const LIMIT = 60;

export function questionResults(rows: QuestionRow[]): SearchResult[] {
  return rows
    .map((q) => {
      const paper = first(q.paper);
      return {
        kind: "question" as const, id: q.id, title: q.text, snippet: q.text, subject_id: paper?.subject_id ?? "",
        subject_code: first(paper?.subject ?? null)?.code ?? "", unit_no: q.module_no, topic_name: first(q.topic)?.name ?? null,
        year: paper?.year ?? null, source: paper ? paperLabel(paper.year, paper.exam_type) : null, votes: 0, score: 0,
      };
    })
    .sort((a, b) => (b.year ?? 0) - (a.year ?? 0) || (a.unit_no ?? 0) - (b.unit_no ?? 0));
}

export function noteResults(rows: NoteRow[]): SearchResult[] {
  return rows
    .map((n) => ({
      kind: "note" as const, id: n.id, title: n.title, snippet: null, subject_id: n.subject_id, subject_code: first(n.subject)?.code ?? "",
      unit_no: first(n.unit)?.unit_no ?? null, topic_name: first(n.topic)?.name ?? null, year: null, source: null, votes: n.upvotes, score: 0,
    }))
    .sort((a, b) => b.votes - a.votes);
}

export function topicResults(rows: TopicRow[]): SearchResult[] {
  return rows
    .map((t) => {
      const unit = first(t.unit);
      return {
        kind: "topic" as const, id: t.id, title: t.name, snippet: null, subject_id: unit?.subject_id ?? "",
        subject_code: first(unit?.subject ?? null)?.code ?? "", unit_no: unit?.unit_no ?? null, topic_name: t.name,
        year: null, source: null, votes: 0, score: 0,
      };
    })
    .sort((a, b) => (a.unit_no ?? 0) - (b.unit_no ?? 0) || a.title.localeCompare(b.title));
}

/** Questions first (newest papers), then notes (best voted), then syllabus topics. */
export async function browseSubject(supabase: SupabaseClient, f: BrowseFilters): Promise<SearchResult[]> {
  const want = (kind: string) => f.type === "" || f.type === kind;
  const [questions, notes, topics] = await Promise.all([
    want("question")
      ? (() => {
          let q = supabase
            .from("questions")
            .select("id, text, module_no, topic:syllabus_topics!topic_id(name), paper:papers!paper_id!inner(year, exam_type, subject_id, status, subject:subjects!subject_id(code))")
            .eq("paper.subject_id", f.subject)
            .eq("paper.status", "done");
          if (f.unit) q = q.eq("module_no", f.unit);
          return q.limit(LIMIT);
        })()
      : Promise.resolve({ data: [] }),
    want("note")
      ? (() => {
          let q = supabase
            .from("notes")
            .select(`id, title, subject_id, upvotes, unit:syllabus_units!unit_id${f.unit ? "!inner" : ""}(unit_no), topic:syllabus_topics!topic_id(name), subject:subjects!subject_id(code)`)
            .eq("subject_id", f.subject)
            .eq("status", "done");
          if (f.unit) q = q.eq("unit.unit_no", f.unit);
          return q.limit(LIMIT);
        })()
      : Promise.resolve({ data: [] }),
    want("topic")
      ? (() => {
          let q = supabase
            .from("syllabus_topics")
            .select("id, name, unit:syllabus_units!unit_id!inner(unit_no, subject_id, subject:subjects!subject_id(code))")
            .eq("unit.subject_id", f.subject);
          if (f.unit) q = q.eq("unit.unit_no", f.unit);
          return q.limit(LIMIT);
        })()
      : Promise.resolve({ data: [] }),
  ]);
  return [
    ...questionResults((questions.data ?? []) as QuestionRow[]),
    ...noteResults((notes.data ?? []) as NoteRow[]),
    ...topicResults((topics.data ?? []) as TopicRow[]),
  ];
}
