import { describe, expect, it } from "vitest";

import { findByUsn, usnMatches, usnQuery } from "./teacher-search";

describe("finding a student by USN (#21)", () => {
  it("matches the whole USN or a part of it, in any case or spacing", () => {
    expect(usnMatches("1RY22CS045", "1RY22CS045")).toBe(true);
    expect(usnMatches("1RY22CS045", "cs 045")).toBe(true);
    expect(usnMatches("1RY22CS045", "CS046")).toBe(false);
    expect(usnMatches(null, "CS045")).toBe(false);
    expect(usnMatches(null, "")).toBe(true);
  });

  it("filters the class list and keeps its order", () => {
    const students = [{ id: "a", usn: "1RY22CS045" }, { id: "b", usn: null }, { id: "c", usn: "1RY22CS145" }];
    expect(findByUsn(students, "45").map((s) => s.id)).toEqual(["a", "c"]);
    expect(findByUsn(students, "").map((s) => s.id)).toEqual(["a", "b", "c"]);
  });

  it("reads the search from the address bar safely", () => {
    expect(usnQuery(" 1ry22cs045 ")).toBe("1RY22CS045");
    expect(usnQuery(["a", "b"])).toBe("");
    expect(usnQuery(undefined)).toBe("");
    expect(usnQuery("x".repeat(40))).toHaveLength(12);
  });
});
