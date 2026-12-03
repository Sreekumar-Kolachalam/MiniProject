import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { QueueItem, UnitGroup } from "@/lib/review";

import { ReviewRow } from "./review-row";

afterEach(cleanup);

const item: QueueItem = {
  question_id: "q1",
  text: "Explain Putnam's resource allocation model.",
  q_no: "9",
  part: "a",
  marks: 10,
  module_no: 5,
  paper_year: 2025,
  exam_type: "regular",
  subject_id: "s1",
  subject_code: "BCS501",
  unit_id: "u5",
  topic_id: null,
  tag_method: "unclassified",
  tag_confidence: 0.3,
};
const units: UnitGroup[] = [
  { unitId: "u1", unitNo: 1, title: "Process", topics: [{ id: "t1", name: "Waterfall model" }] },
  { unitId: "u5", unitNo: 5, title: "Estimation", topics: [{ id: "t5", name: "Empirical Estimation Models" }] },
];

describe("ReviewRow", () => {
  it("marks the printed module's unit and needs a topic before saving", () => {
    render(<ReviewRow item={item} units={units} save={vi.fn()} />);
    expect(screen.getByRole("group", { name: /Module 5: Estimation \(as printed on the paper\)/ })).toBeTruthy();
    expect((screen.getByRole("button", { name: "Save" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("saves the chosen topic and keyword", async () => {
    const save = vi.fn().mockResolvedValue({ ok: true });
    render(<ReviewRow item={item} units={units} save={save} />);
    fireEvent.change(screen.getByLabelText(/Topic for/), { target: { value: "t5" } });
    fireEvent.change(screen.getByLabelText(/Keyword to teach/), { target: { value: "putnam" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(save).toHaveBeenCalledWith({ questionId: "q1", topicId: "t5", keyword: "putnam" }),
    );
    expect(await screen.findByText(/Saved: BCS501/)).toBeTruthy();
  });

  it("shows the error when saving fails", async () => {
    const save = vi.fn().mockResolvedValue({ ok: false, message: "Only admins can fix tags." });
    render(<ReviewRow item={item} units={units} save={save} />);
    fireEvent.change(screen.getByLabelText(/Topic for/), { target: { value: "t1" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Only admins can fix tags.")).toBeTruthy();
  });
});
