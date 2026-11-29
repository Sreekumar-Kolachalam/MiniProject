import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import type { Analysis } from "@/lib/analysis";

import { TopicHeatmap } from "./topic-heatmap";

afterEach(cleanup);

const topic = (id: string, papers: number, marks: number) => ({
  topic_id: id, name: `Topic ${id}`, unit_no: 1, papers, in_last_n: papers, marks_per_paper: marks,
});
const analysis: Analysis = {
  basis: { papers: 2, years: [2024, 2025] },
  topics: [topic("a", 2, 10), ...Array.from({ length: 16 }, (_, i) => topic(`x${i}`, 1, 1)), topic("never", 0, 0)],
  repeats: [],
  papers: [{ id: "p1", label: "2024 regular" }, { id: "p2", label: "2025 makeup" }],
  matrix: { a: { p1: 10, p2: 20 } },
  pool: { level: "university", message: "Based on 2 papers", approximate: false },
};

describe("TopicHeatmap", () => {
  it("has a labelled cell per topic and paper", () => {
    render(<TopicHeatmap analysis={analysis} />);
    expect(screen.getByLabelText("Topic a, 2025 makeup: 20 marks")).toBeTruthy();
    expect(screen.getByRole("columnheader", { name: "2024 regular" })).toBeTruthy();
  });

  it("shows the top 15 asked topics and can show all, including never-asked ones", () => {
    render(<TopicHeatmap analysis={analysis} />);
    expect(screen.getAllByRole("row")).toHaveLength(16); // header + 15
    fireEvent.click(screen.getByRole("button", { name: /Show all 18 topics/ }));
    expect(screen.getAllByRole("row")).toHaveLength(19);
    expect(screen.getByLabelText("Topic never, 2024 regular: not asked")).toBeTruthy();
  });
});
