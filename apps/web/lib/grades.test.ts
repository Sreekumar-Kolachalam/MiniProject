import { describe, expect, it } from "vitest";

import { bestPossible, cgpa, gradeFor, neededPaper, planForSgpa, result, sgpa, type Entry } from "./grades";

const entry = (extra: Partial<Entry> = {}): Entry => ({
  key: "s1", code: "BCS501", name: "SE", credits: 4, cieOnly: false, cie: null, see: null, target: null, ...extra,
});

describe("grades (VTU 2022 regulations, change request #18)", () => {
  it("letter grades follow the official table", () => {
    expect([95, 85, 75, 65, 57, 52, 45, 39].map(gradeFor)).toEqual(["O", "A+", "A", "B+", "B", "C", "P", "F"]);
  });

  it("total = CIE + exam/2; the exam needs 35/100 and the total 40", () => {
    expect(result(entry({ cie: 38, see: 72 }))).toEqual({ kind: "graded", total: 74, grade: "A", points: 8 });
    expect(result(entry({ cie: 45, see: 30 })).kind === "graded" && result(entry({ cie: 45, see: 30 }))).toMatchObject({ grade: "F" });
    expect(result(entry({ cie: 20, see: 36 }))).toMatchObject({ total: 38, grade: "F" });
  });

  it("less than 20/50 in CIE means you can't sit the exam", () => {
    expect(result(entry({ cie: 18, see: 90 })).kind).toBe("not eligible");
  });

  it("a course with no exam is graded on CIE out of 100", () => {
    expect(result(entry({ cieOnly: true, cie: 88 }))).toMatchObject({ grade: "A+", points: 9 });
  });

  it("what do I need in the exam: CIE 38 needs 64/100 for an A, 35 to pass", () => {
    expect(neededPaper(38, "A")).toEqual({ paper: 64, possible: true });
    expect(neededPaper(38, "P")).toEqual({ paper: 35, possible: true }); // the 35% rule, not just 40 overall
    expect(neededPaper(25, "O")).toEqual({ paper: 130, possible: false });
    expect(bestPossible(25)).toBe("A"); // 25 + 100/2 = 75
  });

  it("SGPA = Σ(points × credits) ÷ Σ credits; targets make it a projection", () => {
    const s = sgpa([
      entry({ cie: 38, see: 72 }), // A = 8, 4 credits
      entry({ key: "s2", code: "BRMK557", credits: 3, cie: 40, target: "A+" }), // projected 9
      entry({ key: "s3", code: "BCS503", credits: 4, cie: 30 }), // no exam, no target
    ]);
    expect(s).toEqual({ value: 8.43, credits: 7, projected: true, missing: ["BCS503"] });
  });

  it("CGPA weights each semester by its credits", () => {
    expect(cgpa([{ semester: 4, sgpa: 8, credits: 20 }], { value: 9, credits: 20, projected: false, missing: [] })).toBe(8.5);
    expect(cgpa([], null)).toBeNull();
  });

  it("a target SGPA turns into a grade and exam mark per course", () => {
    const plan = planForSgpa(
      [entry({ cie: 38, see: 72 }), entry({ key: "s2", code: "BCS502", credits: 4, cie: 40 })],
      8.5,
    );
    // known: A (8) × 4; need (8.5 × 8 − 32) / 4 = 9 average on BCS502 -> A+, 80 total -> paper 80
    expect(plan).toEqual({ possible: true, averagePoints: 9, courses: [{ code: "BCS502", grade: "A+", paper: 80, possible: true }] });
  });

  it("an impossible target says so", () => {
    const plan = planForSgpa([entry({ cie: 20, see: 40 }), entry({ key: "s2", code: "BCS502", credits: 4, cie: 22 })], 9.8);
    expect(plan?.possible).toBe(false);
  });
});
