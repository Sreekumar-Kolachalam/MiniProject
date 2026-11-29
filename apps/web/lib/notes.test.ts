import { describe, expect, it } from "vitest";

import { nextVote, noteFormSchema, scoreAfter } from "./notes";

describe("votes", () => {
  it("toggles a vote off when clicked again", () => {
    expect(nextVote(null, 1)).toBe(1);
    expect(nextVote(1, 1)).toBeNull();
    expect(nextVote(1, -1)).toBe(-1);
  });
  it("updates the score optimistically", () => {
    expect(scoreAfter(3, null, 1)).toBe(4);
    expect(scoreAfter(3, 1, -1)).toBe(1);
    expect(scoreAfter(3, -1, null)).toBe(4);
  });
});

describe("noteFormSchema", () => {
  const topicId = "00000000-0000-0000-0000-0000000000aa";
  it("accepts a titled note with the copyright box ticked", () => {
    expect(noteFormSchema.safeParse({ title: " COCOMO ", topicId, copyright: true }).success).toBe(true);
  });
  it("requires the copyright confirmation", () => {
    const r = noteFormSchema.safeParse({ title: "COCOMO", topicId, copyright: false });
    expect(r.error?.issues[0].message).toBe("Confirm these are your own notes or a question paper");
  });
  it("requires a title and a topic", () => {
    const r = noteFormSchema.safeParse({ title: "ab", topicId: "", copyright: true });
    expect(r.error?.issues.map((i) => i.path[0])).toEqual(["title", "topicId"]);
  });
});
