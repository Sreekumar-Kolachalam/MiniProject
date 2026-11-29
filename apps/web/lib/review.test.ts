import { describe, expect, it } from "vitest";

import { groupTopics, guessLabel, questionLabel, type QueueItem } from "./review";

const item: QueueItem = {
  question_id: "q1",
  text: "Explain Putnam's model.",
  q_no: "9",
  part: "a",
  marks: 10,
  module_no: 5,
  paper_year: 2025,
  exam_type: "regular",
  subject_id: "s1",
  subject_code: "BCS501",
  unit_id: null,
  topic_id: null,
  tag_method: "unclassified",
  tag_confidence: 0.3,
};

describe("review helpers", () => {
  it("groups units by subject in unit order with topics sorted", () => {
    const grouped = groupTopics([
      { id: "u2", subject_id: "s1", unit_no: 2, title: "Two", syllabus_topics: [{ id: "b", name: "Beta" }] },
      {
        id: "u1",
        subject_id: "s1",
        unit_no: 1,
        title: "One",
        syllabus_topics: [
          { id: "z", name: "Zeta" },
          { id: "a", name: "Alpha" },
        ],
      },
    ]);
    expect(grouped.s1.map((u) => u.unitNo)).toEqual([1, 2]);
    expect(grouped.s1[0].topics.map((t) => t.name)).toEqual(["Alpha", "Zeta"]);
  });

  it("labels questions and guesses", () => {
    expect(questionLabel(item)).toBe("BCS501 · 2025 regular · Q9a");
    expect(guessLabel(item)).toBe("No confident guess");
    expect(guessLabel({ ...item, tag_method: "tfidf", tag_confidence: 0.42 })).toBe("tfidf, 42% confident");
  });
});
