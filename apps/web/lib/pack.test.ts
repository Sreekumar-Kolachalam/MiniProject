import { describe, expect, it } from "vitest";

import { notesByModule, paperLabel, paperLabels, paperSections, questionMarks, type PackNote, type PaperQuestion } from "./pack";

function note(id: string, covers: PackNote["covers"], unit: number | null): PackNote {
  return { id, title: id, file_path: `s/${id}.pdf`, score: 0, is_mine: false, contributor: "A", by_teacher: false, covers, unit_no: unit, topic_name: covers === "topic" ? "COCOMO" : null };
}

describe("notesByModule", () => {
  it("puts each note under its module, whole-module notes first, and whole-subject notes apart", () => {
    const units = [{ unitNo: 2, title: "Agile" }, { unitNo: 1, title: "Intro" }];
    const { modules, subject } = notesByModule(
      [note("t1", "topic", 1), note("m1", "module", 1), note("m2", "module", 2), note("all", "subject", null)],
      units,
    );
    expect(modules.map((m) => [m.unitNo, m.notes.map((n) => n.id)])).toEqual([[1, ["m1", "t1"]], [2, ["m2"]]]);
    expect(subject.map((n) => n.id)).toEqual(["all"]);
  });

  it("keeps modules with no notes, so the page can ask for some", () => {
    const { modules } = notesByModule([], [{ unitNo: 1, title: "Intro" }]);
    expect(modules).toEqual([{ unitNo: 1, title: "Intro", notes: [] }]);
  });
});

describe("past papers", () => {
  it("names the exam session", () => {
    expect(paperLabel(2026, "regular")).toBe("2026 regular exam");
    expect(paperLabel(2024, "model")).toBe("2024 model question paper");
    expect(paperLabel(2025, "makeup")).toBe("2025 makeup / supplementary exam");
  });

  it("numbers papers of the same session so each one can be told apart", () => {
    expect(paperLabels([{ year: 2026, examType: "regular" }, { year: 2025, examType: "regular" }, { year: 2025, examType: "regular" }])).toEqual([
      "2026 regular exam", "2025 regular exam, paper 1", "2025 regular exam, paper 2",
    ]);
  });

  it("rebuilds the paper in order, by module and question", () => {
    const q = (q_no: string, part: string | null, module_no: number, marks = 10): PaperQuestion => ({ id: `${q_no}${part ?? ""}`, q_no, part, text: "x", marks, module_no });
    const modules = paperSections([q("10", "a", 5), q("2", null, 1, 20), q("1", "b", 1), q("1", "a", 1), q("9", "a", 5)]);
    expect(modules.map((m) => [m.moduleNo, m.questions.map((g) => [g.qNo, g.parts.map((p) => p.id)])])).toEqual([
      [1, [["1", ["1a", "1b"]], ["2", ["2"]]]],
      [5, [["9", ["9a"]], ["10", ["10a"]]]],
    ]);
    expect(questionMarks(modules[0].questions[0])).toBe(20);
  });
});
