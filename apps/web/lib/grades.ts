/**
 * Grades, SGPA and "what do I need in the exam?" (change request #18). Formulas only.
 *
 * VTU 2022-scheme regulations (dataset/vtu/college-docs/vtu-2022-scheme-regulations.pdf):
 * - 22OB 4.1/4.4: CIE out of 50, SEE out of 50; the SEE paper is set for 100 marks and scaled
 *   down to 50.
 * - 22OB 6.3: at least 40% of CIE (20/50) to sit the SEE; at least 35% of SEE (17.5/50, i.e.
 *   35 marks on the paper) to pass it; at least 40/100 overall. Pass = grade P or better.
 * - 22OB 6.1: letter grade from the total percentage (table below); SGPA = Σ(grade points ×
 *   credits) ÷ Σ credits, to two decimal places; CGPA the same over all semesters.
 * Courses with no SEE (e.g. the mini project) are graded on CIE alone (out of 100).
 * Keep in step with services/ai/app/planner/exam_need.py.
 */

export const GRADE_SCALE = [
  { grade: "O", points: 10, min: 90 },
  { grade: "A+", points: 9, min: 80 },
  { grade: "A", points: 8, min: 70 },
  { grade: "B+", points: 7, min: 60 },
  { grade: "B", points: 6, min: 55 },
  { grade: "C", points: 5, min: 50 },
  { grade: "P", points: 4, min: 40 },
] as const;
export type Grade = (typeof GRADE_SCALE)[number]["grade"] | "F";
export const PASS_GRADES = GRADE_SCALE.map((g) => g.grade);

export const CIE_MAX = 50;
export const CIE_MIN_FOR_SEE = 20;
export const PAPER_MAX = 100;
export const PAPER_PASS = 35;
export const TOTAL_PASS = 40;

export type Entry = {
  key: string; // subject id or course code
  code: string;
  name: string;
  credits: number;
  cieOnly: boolean;
  cie: number | null; // /50 (or /100 when cieOnly)
  see: number | null; // the exam paper, /100
  target: Grade | null;
};

export function gradeFor(total: number): Grade {
  return GRADE_SCALE.find((g) => total >= g.min)?.grade ?? "F";
}

export function pointsFor(grade: Grade): number {
  return GRADE_SCALE.find((g) => g.grade === grade)?.points ?? 0;
}

export type Result =
  | { kind: "graded"; total: number; grade: Grade; points: number; note?: string }
  | { kind: "not eligible"; note: string }
  | { kind: "waiting" };

/** The course's result if the marks are all in. */
export function result(e: Entry): Result {
  if (e.cie === null) return { kind: "waiting" };
  if (e.cieOnly) {
    const grade = gradeFor(e.cie);
    return { kind: "graded", total: e.cie, grade, points: pointsFor(grade) };
  }
  if (e.cie < CIE_MIN_FOR_SEE) {
    return { kind: "not eligible", note: `You need at least ${CIE_MIN_FOR_SEE}/50 in CIE to sit the exam.` };
  }
  if (e.see === null) return { kind: "waiting" };
  const total = Math.round((e.cie + e.see / 2) * 10) / 10;
  if (e.see < PAPER_PASS) {
    return { kind: "graded", total, grade: "F", points: 0, note: `The exam needs at least ${PAPER_PASS}/100 to pass.` };
  }
  const grade = gradeFor(total);
  return { kind: "graded", total, grade, points: pointsFor(grade) };
}

export type Need = { paper: number; possible: boolean };

/** The lowest exam paper mark (/100) that gives at least this grade, with this CIE. */
export function neededPaper(cie: number, grade: Grade): Need {
  const min = GRADE_SCALE.find((g) => g.grade === grade)?.min ?? TOTAL_PASS;
  const paper = Math.max(PAPER_PASS, Math.ceil((min - cie) * 2));
  return { paper, possible: cie >= CIE_MIN_FOR_SEE && paper <= PAPER_MAX };
}

/** The best grade still possible with this CIE (exam paper 100/100). */
export function bestPossible(cie: number): Grade {
  return cie < CIE_MIN_FOR_SEE ? "F" : gradeFor(cie + PAPER_MAX / 2);
}

/** The grade used for the SGPA: the real one when known, else the target (a projection). */
export function gradeForSgpa(e: Entry): { grade: Grade; projected: boolean } | null {
  const r = result(e);
  if (r.kind === "graded") return { grade: r.grade, projected: false };
  if (r.kind === "not eligible") return { grade: "F", projected: false };
  return e.target ? { grade: e.target, projected: true } : null;
}

export type Sgpa = { value: number; credits: number; projected: boolean; missing: string[] };

/** Σ(points × credits) ÷ Σ credits over courses with a grade; names the courses left out. */
export function sgpa(entries: Entry[]): Sgpa | null {
  let weighted = 0;
  let credits = 0;
  let projected = false;
  const missing: string[] = [];
  for (const e of entries) {
    if (e.credits <= 0) continue;
    const g = gradeForSgpa(e);
    if (!g) {
      missing.push(e.code);
      continue;
    }
    weighted += pointsFor(g.grade) * e.credits;
    credits += e.credits;
    projected ||= g.projected;
  }
  if (!credits) return null;
  return { value: Math.round((weighted / credits) * 100) / 100, credits, projected, missing };
}

export type Past = { semester: number; sgpa: number; credits: number };

/** CGPA over earlier semesters (as entered) plus this one. */
export function cgpa(past: Past[], current: Sgpa | null): number | null {
  const all = [...past.map((p) => ({ v: p.sgpa, c: p.credits })), ...(current ? [{ v: current.value, c: current.credits }] : [])];
  const credits = all.reduce((s, x) => s + x.c, 0);
  if (!credits) return null;
  return Math.round((all.reduce((s, x) => s + x.v * x.c, 0) / credits) * 100) / 100;
}

export type TargetPlan = {
  possible: boolean;
  /** For each course still waiting for its exam: the grade to aim for and the exam mark. */
  courses: { code: string; grade: Grade; paper: number | null; possible: boolean }[];
  averagePoints: number;
};

/**
 * Reaching a target SGPA: the courses already graded count as they are; the rest need an
 * average of `averagePoints`, so each aims for the lowest grade with at least that many points.
 */
export function planForSgpa(entries: Entry[], target: number): TargetPlan | null {
  let known = 0;
  let total = 0;
  const open: Entry[] = [];
  for (const e of entries) {
    if (e.credits <= 0) continue;
    total += e.credits;
    const r = result(e);
    if (r.kind === "graded") known += r.points * e.credits;
    else if (r.kind === "not eligible") known += 0;
    else open.push(e);
  }
  const openCredits = open.reduce((s, e) => s + e.credits, 0);
  if (!total || !openCredits) return null;
  const averagePoints = Math.max(0, (target * total - known) / openCredits);
  const aim = [...GRADE_SCALE].reverse().find((g) => g.points >= averagePoints - 1e-9);
  if (!aim) return { possible: false, courses: [], averagePoints: Math.round(averagePoints * 100) / 100 };
  const courses = open.map((e) => {
    if (e.cieOnly || e.cie === null) return { code: e.code, grade: aim.grade as Grade, paper: null, possible: true };
    const need = neededPaper(e.cie, aim.grade);
    return { code: e.code, grade: aim.grade as Grade, paper: need.paper, possible: need.possible };
  });
  return {
    possible: courses.every((c) => c.possible),
    courses,
    averagePoints: Math.round(averagePoints * 100) / 100,
  };
}

/**
 * Other 5th-semester CSE courses from the official 2022 scheme, so the SGPA covers the whole
 * semester (dataset/vtu/official/CSE-5th-sem-scheme-2022.pdf). The mini project has CIE only.
 */
export const OTHER_COURSES: Record<number, { code: string; name: string; credits: number; cieOnly: boolean }[]> = {
  5: [
    { code: "BCSL504", name: "Web Technology Lab", credits: 1, cieOnly: false },
    { code: "BCS586", name: "Mini Project", credits: 2, cieOnly: true },
    { code: "BCS508", name: "Environmental Studies and E-waste Management", credits: 1, cieOnly: false },
  ],
};
