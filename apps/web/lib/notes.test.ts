import { describe, expect, it } from "vitest";

import { browseChoice, nextVote, noteFormSchema, scoreAfter } from "./notes";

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
  const unitId = "00000000-0000-0000-0000-0000000000bb";
  it("accepts a titled note with the copyright box ticked", () => {
    expect(noteFormSchema.safeParse({ title: " COCOMO ", unitId, topicId, copyright: true }).success).toBe(true);
  });
  it("requires the copyright confirmation", () => {
    const r = noteFormSchema.safeParse({ title: "COCOMO", unitId, topicId, copyright: false });
    expect(r.error?.issues[0].message).toBe("Confirm these are your own notes or a question paper");
  });
  it("requires a title and what the notes cover", () => {
    const r = noteFormSchema.safeParse({ title: "ab", unitId: "", topicId: "", copyright: true });
    expect(r.error?.issues.map((i) => i.path[0])).toEqual(["title", "unitId"]);
    expect(r.error?.issues[1].message).toBe("Choose the module these notes cover, or the whole subject");
  });
  it("needs no topic for notes on a whole module or the whole subject", () => {
    expect(noteFormSchema.safeParse({ title: "Module 2 notes", unitId, topicId: "", copyright: true }).success).toBe(true);
    expect(noteFormSchema.safeParse({ title: "All modules", unitId: "all", topicId: "", copyright: true }).success).toBe(true);
  });
});

describe("browseChoice", () => {
  const groups = [{ unitId: "u1", topics: [{ id: "t1" }, { id: "t2" }] }];
  it("reads a topic or a whole module from the topic box", () => {
    expect(browseChoice("t2", groups)).toEqual({ kind: "topic", id: "t2" });
    expect(browseChoice("module:u1", groups)).toEqual({ kind: "module", id: "u1" });
  });
  it("ignores anything that is not in this subject", () => {
    expect(browseChoice("module:u9", groups)).toBeNull();
    expect(browseChoice("t9", groups)).toBeNull();
    expect(browseChoice(undefined, groups)).toBeNull();
    expect(browseChoice(["t1"], groups)).toBeNull();
  });
});
