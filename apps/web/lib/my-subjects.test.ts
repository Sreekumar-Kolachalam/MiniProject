import { describe, expect, it } from "vitest";

import { checkSelection, defaultSelection, electiveGroupLabel, groupSubjects, selectionDiff } from "./my-subjects";
import type { Subject } from "./onboarding";

const s = (id: string, code: string, kind: "core" | "elective" = "core", group: string | null = null): Subject => ({
  id, university_id: "u", code, name: code, scheme_year: 2022, branch: "CSE", semester: 5, kind, elective_group: group,
});
const offered = [
  s("se", "BCS501"), s("cn", "BCS502"), s("toc", "BCS503"), s("rm", "BRMK557"),
  s("unix", "BCS515C", "elective", "PE-1"), s("ai", "BCS515B", "elective", "PE-1"),
];

describe("my subjects (change request #10)", () => {
  it("groups core subjects and electives, sorted by code", () => {
    const g = groupSubjects(offered);
    expect(g.core.map((x) => x.code)).toEqual(["BCS501", "BCS502", "BCS503", "BRMK557"]);
    expect(g.electives).toEqual([{ group: "PE-1", subjects: [offered[5], offered[4]] }]);
  });

  it("starts with every core subject ticked and no elective", () => {
    expect(defaultSelection(offered).sort()).toEqual(["cn", "rm", "se", "toc"]);
  });

  it("accepts one elective per group, refuses two or unknown subjects", () => {
    expect(checkSelection(["se", "unix"], offered)).toEqual({ ok: true, ids: ["se", "unix"] });
    expect(checkSelection(["unix", "ai"], offered)).toEqual({ ok: false, message: "Pick only one elective from PE-1." });
    expect(checkSelection(["se", "other-university"], offered).ok).toBe(false);
    expect(checkSelection([], offered)).toEqual({ ok: false, message: "Pick at least one subject." });
  });

  it("works out what to add and remove", () => {
    expect(selectionDiff(["se", "cn"], ["cn", "unix"])).toEqual({ add: ["unix"], remove: ["se"] });
  });

  it("names elective groups in plain words", () => {
    expect(electiveGroupLabel("PE-1")).toBe("Professional elective 1");
    expect(electiveGroupLabel("Open elective")).toBe("Open elective");
  });
});
