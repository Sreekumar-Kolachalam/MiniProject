import { describe, expect, it } from "vitest";

import { daysUntil, examCountdown, likelyQuestions, progress, shortDay, topicsInPlan, type StudyTask } from "./study";

const task = (extra: Partial<StudyTask>): StudyTask => ({
  id: "t", date: "2026-12-01", minutes: 60, kind: "study", reason: "high marks", done: false,
  topicId: "a", topicName: "COCOMO", ...extra,
});

describe("study helpers (change request #9)", () => {
  it("counts days to the exam and says it plainly", () => {
    expect(daysUntil("2026-11-30", "2026-12-14")).toBe(14);
    expect(examCountdown(14)).toBe("Exam in 14 days");
    expect(examCountdown(1)).toBe("Exam tomorrow");
    expect(examCountdown(0)).toBe("Exam today");
    expect(examCountdown(-3)).toBe("Exam was 3 days ago");
  });

  it("shows progress through the plan", () => {
    expect(progress([task({ done: true }), task({}), task({}), task({ done: true })])).toEqual({ done: 2, total: 4, percent: 50 });
    expect(progress([])).toEqual({ done: 0, total: 0, percent: 0 });
  });

  it("sums each topic's time and dates, earliest topic first; past-paper days are left out", () => {
    const rows = topicsInPlan([
      task({ id: "1", topicId: "b", topicName: "UDP", date: "2026-12-03", minutes: 45 }),
      task({ id: "2", date: "2026-12-01", minutes: 90 }),
      task({ id: "3", date: "2026-12-02", kind: "revision", minutes: 15, done: true }),
      task({ id: "4", kind: "pyq", topicId: null, topicName: null, date: "2026-12-10", minutes: 180 }),
    ]);
    expect(rows.map((r) => [r.name, r.minutes, r.sessions, r.revisions, r.firstDate, r.lastDate, r.doneSessions])).toEqual([
      ["COCOMO", 105, 2, 1, "2026-12-01", "2026-12-02", 1],
      ["UDP", 45, 1, 0, "2026-12-03", "2026-12-03", 0],
    ]);
  });

  it("puts repeated questions first with their count, then the rest newest first", () => {
    const qs = [
      { id: "q1", text: "Explain COCOMO II.", marks: 10, year: 2025, examType: "regular" },
      { id: "q2", text: "Explain the COCOMO II model.", marks: 10, year: 2026, examType: "regular" },
      { id: "q3", text: "Estimate effort for 30 KLOC.", marks: 8, year: 2024, examType: "model" },
      { id: "q4", text: "What is function point analysis?", marks: 6, year: 2026, examType: "regular" },
    ];
    const out = likelyQuestions(qs, [{ text: "Explain COCOMO II.", times_asked: 2, questions: [{ id: "q1" }, { id: "q2" }] }]);
    expect(out.map((o) => [o.question.id, o.timesAsked, o.years])).toEqual([
      ["q2", 2, [2025, 2026]],
      ["q4", 1, [2026]],
      ["q3", 1, [2024]],
    ]);
  });

  it("writes short dates the same everywhere", () => {
    expect(shortDay("2026-12-01")).toBe("Tue 1 Dec");
  });
});
