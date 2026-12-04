/**
 * Change request #19: the subject pack. Pure helpers: notes grouped by module, and a past paper
 * rebuilt from its stored questions (module by module, the two choices of each module joined by
 * "OR").
 */

export type PackNote = {
  id: string;
  title: string;
  file_path: string;
  score: number;
  is_mine: boolean;
  contributor: string;
  by_teacher: boolean;
  covers: "topic" | "module" | "subject";
  unit_no: number | null;
  topic_name: string | null;
};

export type PackUnit = { unitNo: number; title: string };
export type ModuleNotes = PackUnit & { notes: PackNote[] };

/** Module 1..N, each with its whole-module notes then its topic notes; then whole-subject notes. */
export function notesByModule(notes: PackNote[], units: PackUnit[]): { modules: ModuleNotes[]; subject: PackNote[] } {
  const rank = (n: PackNote) => (n.covers === "module" ? 0 : 1);
  const modules = [...units]
    .sort((a, b) => a.unitNo - b.unitNo)
    .map((u) => ({
      ...u,
      notes: notes.filter((n) => n.covers !== "subject" && n.unit_no === u.unitNo).sort((a, b) => rank(a) - rank(b)),
    }));
  return { modules, subject: notes.filter((n) => n.covers === "subject") };
}

const EXAM_LABEL: Record<string, string> = {
  regular: "regular exam",
  makeup: "makeup / supplementary exam",
  model: "model question paper",
};

/** "2026 regular exam", "2024 model question paper". */
export function paperLabel(year: number, examType: string): string {
  return `${year} ${EXAM_LABEL[examType] ?? examType}`;
}

export type PaperQuestion = {
  id: string;
  q_no: string;
  part: string | null;
  text: string;
  marks: number | null;
  module_no: number | null;
};

export type PaperQuestionGroup = { qNo: string; parts: PaperQuestion[] };
/** One module of a paper: its questions in order; the student answers one of them (OR). */
export type PaperModule = { moduleNo: number | null; questions: PaperQuestionGroup[] };

function qNumber(q: string): number {
  const n = Number.parseInt(q, 10);
  return Number.isNaN(n) ? Number.MAX_SAFE_INTEGER : n;
}

/** Questions in paper order (Q1a, Q1b, Q2, … Q10), grouped by question, then by module. */
export function paperSections(questions: PaperQuestion[]): PaperModule[] {
  const sorted = [...questions].sort(
    (a, b) => qNumber(a.q_no) - qNumber(b.q_no) || a.q_no.localeCompare(b.q_no) || (a.part ?? "").localeCompare(b.part ?? ""),
  );
  const modules: PaperModule[] = [];
  for (const q of sorted) {
    let mod = modules.at(-1);
    if (!mod || mod.moduleNo !== q.module_no) {
      mod = { moduleNo: q.module_no, questions: [] };
      modules.push(mod);
    }
    let group = mod.questions.at(-1);
    if (!group || group.qNo !== q.q_no) {
      group = { qNo: q.q_no, parts: [] };
      mod.questions.push(group);
    }
    group.parts.push(q);
  }
  return modules;
}

/** Marks of one question (all its parts), e.g. 20. */
export function questionMarks(group: PaperQuestionGroup): number {
  return group.parts.reduce((sum, p) => sum + (p.marks ?? 0), 0);
}

/** Labels for a list of papers; papers sharing a label are numbered ("2025 regular exam, paper 2"). */
export function paperLabels(papers: { year: number; examType: string }[]): string[] {
  const labels = papers.map((p) => paperLabel(p.year, p.examType));
  const seen = new Map<string, number>();
  return labels.map((l) => {
    if (labels.filter((x) => x === l).length === 1) return l;
    const n = (seen.get(l) ?? 0) + 1;
    seen.set(l, n);
    return `${l}, paper ${n}`;
  });
}
