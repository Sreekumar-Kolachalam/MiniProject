import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { latestQuestionId, type Analysis } from "@/lib/analysis";

import { repeatBadgeClass, RepeatedQuestions, unitTagClass } from "./repeated-questions";

afterEach(cleanup);

const analysis = {
  basis: { papers: 5, years: [2024, 2025, 2026] },
  topics: [{ topic_id: "t-cocomo", name: "Empirical Estimation Models", unit_no: 5, papers: 2, in_last_n: 2, marks_per_paper: 2 }],
  repeats: [
    {
      text: "Explain COCOMO II model.",
      times_asked: 3,
      years: [2025, 2026],
      topic_id: "t-cocomo",
      questions: [{ id: "q-old", year: 2025 }, { id: "q-new", year: 2026 }],
    },
    { text: "Define software process.", times_asked: 2, years: [2024, 2025] },
  ],
  papers: [],
  matrix: {},
  pool: { level: "own", message: "", approximate: false },
} as Analysis;

describe("RepeatedQuestions", () => {
  it("shows a badge, the unit tag, year chips, answer steps and links to the newest copy", () => {
    render(<RepeatedQuestions analysis={analysis} />);
    const first = screen.getAllByRole("listitem").find((li) => li.textContent?.includes("COCOMO"))!;
    expect(within(first).getByLabelText("Asked 3 times")).toBeTruthy();
    expect(within(first).getByText("U5 · Empirical Estimation Models")).toBeTruthy();
    expect(within(first).getByText("2026")).toBeTruthy();
    expect(within(first).getByRole("link").getAttribute("href")).toBe("/questions/q-new");
    expect(within(first).getByRole("list", { name: "How to answer" }).children.length).toBeGreaterThan(2);
  });

  it("still shows older cached analyses without topic or question ids (no link)", () => {
    render(<RepeatedQuestions analysis={analysis} />);
    expect(screen.getByText("Define software process.").closest("a")).toBeNull();
  });
});

describe("helpers", () => {
  it("picks the newest question and stronger badges for more repeats", () => {
    expect(latestQuestionId(analysis.repeats[0])).toBe("q-new");
    expect(latestQuestionId(analysis.repeats[1])).toBeNull();
    expect(repeatBadgeClass(3)).toContain("bg-foreground");
    expect(repeatBadgeClass(2)).toContain("border");
    expect(unitTagClass(1)).not.toBe(unitTagClass(2));
    expect(unitTagClass(6)).toBe(unitTagClass(1));
  });
});
