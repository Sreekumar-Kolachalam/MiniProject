import { describe, expect, it } from "vitest";

import {
  choicesConsistent,
  subjectsFor,
  validateOnboarding,
  type OnboardingOptions,
  type Subject,
} from "./onboarding";

const VTU = "00000000-0000-0000-0000-000000000001";
const OTHER = "00000000-0000-0000-0000-000000000099";
const COLLEGE = "00000000-0000-0000-0000-000000000002";

const options: OnboardingOptions = {
  universities: [{ id: VTU, name: "VTU", short_name: "VTU" }],
  colleges: [{ id: COLLEGE, university_id: VTU, name: "Demo" }],
  programs: [{ id: "p1", university_id: VTU, code: "CSE", name: "Computer Science" }],
  subjects: [],
};

describe("validateOnboarding", () => {
  it("accepts a complete choice and turns semester into a number", () => {
    const result = validateOnboarding({
      universityId: VTU,
      collegeId: COLLEGE,
      branch: "CSE",
      semester: "5",
    });
    expect(result).toEqual({
      ok: true,
      data: { accountType: "student", universityId: VTU, collegeId: COLLEGE, branch: "CSE", semester: 5, usn: "", prevSgpa: null },
    });
  });

  it("keeps a teacher choice and refuses anything else (change request #17)", () => {
    const base = { universityId: VTU, collegeId: COLLEGE, branch: "CSE", semester: "5" };
    const teacher = validateOnboarding({ ...base, accountType: "teacher" });
    expect(teacher.ok && teacher.data.accountType).toBe("teacher");
    const admin = validateOnboarding({ ...base, accountType: "admin" });
    expect(admin).toEqual({ ok: false, errors: { accountType: "Choose student or teacher" } });
  });

  it("reports one message per missing field", () => {
    const result = validateOnboarding({ universityId: "", collegeId: "", branch: "", semester: "" });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors).toEqual({
      universityId: "Choose your university",
      collegeId: "Choose your college",
      branch: "Choose your branch",
      semester: "Choose your semester",
    });
  });

  it("tidies a USN and reads the SGPA as a number (change request #20)", () => {
    const base = { universityId: VTU, collegeId: COLLEGE, branch: "CSE", semester: "5" };
    const result = validateOnboarding({ ...base, usn: " 1ry22 cs045 ", prevSgpa: "7.85" });
    expect(result.ok && [result.data.usn, result.data.prevSgpa]).toEqual(["1RY22CS045", 7.85]);
  });

  it.each([["usn", "RY22CS045"], ["usn", "1RY22CS45"], ["prevSgpa", "11"], ["prevSgpa", "7.855"], ["prevSgpa", "abc"]])(
    "refuses %s %s with a message",
    (field, value) => {
      const result = validateOnboarding({ universityId: VTU, collegeId: COLLEGE, branch: "CSE", semester: "5", [field]: value });
      expect(result.ok).toBe(false);
      if (!result.ok) expect(Object.keys(result.errors)).toEqual([field]);
    },
  );

  it.each(["0", "9", "2.5", "abc"])("rejects semester %s", (semester) => {
    const result = validateOnboarding({ universityId: VTU, collegeId: COLLEGE, branch: "CSE", semester });
    expect(result.ok).toBe(false);
  });
});

describe("choicesConsistent", () => {
  const base = { universityId: VTU, collegeId: COLLEGE, branch: "CSE", semester: 5 };

  it("accepts a college and branch from the chosen university", () => {
    expect(choicesConsistent(base, options)).toBe(true);
  });

  it("rejects a college from another university", () => {
    expect(choicesConsistent({ ...base, universityId: OTHER }, options)).toBe(false);
  });

  it("rejects an unknown branch", () => {
    expect(choicesConsistent({ ...base, branch: "MECH" }, options)).toBe(false);
  });
});

describe("subjectsFor", () => {
  const s = (code: string, semester: number, university_id = VTU, branch = "CSE"): Subject => ({
    id: code,
    university_id,
    code,
    name: code,
    scheme_year: 2022,
    branch,
    semester,
  });

  it("filters by university, branch and semester, sorted by code", () => {
    const all = [s("BCS503", 5), s("BCS501", 5), s("BCS401", 4), s("BEC501", 5, VTU, "ECE"), s("X501", 5, OTHER)];
    expect(subjectsFor(all, VTU, "CSE", 5).map((x) => x.code)).toEqual(["BCS501", "BCS503"]);
  });
});
