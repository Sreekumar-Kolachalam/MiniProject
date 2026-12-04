import { describe, expect, it } from "vitest";

import { noteResults, questionResults, topicResults } from "./search-browse";

describe("browsing a subject with an empty search box", () => {
  it("lists questions newest paper first, with where they come from", () => {
    const paper = (year: number) => ({ year, exam_type: "regular", subject_id: "s", subject: { code: "BCS515C" } });
    const list = questionResults([
      { id: "old", text: "Explain shell.", module_no: 1, topic: null, paper: paper(2024) },
      { id: "new", text: "What is a process?", module_no: 1, topic: [{ name: "Processes" }], paper: paper(2026) },
    ]);
    expect(list.map((r) => r.id)).toEqual(["new", "old"]);
    expect(list[0]).toMatchObject({ kind: "question", snippet: "What is a process?", subject_code: "BCS515C", unit_no: 1, topic_name: "Processes", source: "2026 regular exam" });
  });

  it("lists notes best voted first and topics by module", () => {
    const notes = noteResults([
      { id: "a", title: "A", subject_id: "s", upvotes: 1, unit: { unit_no: 1 }, topic: null, subject: { code: "BCS515C" } },
      { id: "b", title: "B", subject_id: "s", upvotes: 5, unit: null, topic: null, subject: { code: "BCS515C" } },
    ]);
    expect(notes.map((r) => [r.id, r.unit_no])).toEqual([["b", null], ["a", 1]]);
    const unit = (n: number) => ({ unit_no: n, subject_id: "s", subject: { code: "BCS515C" } });
    const topics = topicResults([{ id: "t2", name: "Signals", unit: unit(2) }, { id: "t1", name: "Shells", unit: unit(1) }]);
    expect(topics.map((r) => [r.kind, r.title, r.unit_no])).toEqual([["topic", "Shells", 1], ["topic", "Signals", 2]]);
  });
});
