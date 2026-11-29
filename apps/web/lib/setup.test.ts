import { describe, expect, it } from "vitest";

import { validateSetup } from "./setup";

const TODAY = "2027-01-04";

describe("validateSetup", () => {
  it("accepts a future exam and sensible hours", () => {
    expect(validateSetup({ examDate: "2027-01-20", hoursPerDay: "2.5" }, TODAY)).toEqual({
      ok: true, examDate: "2027-01-20", hoursPerDay: 2.5,
    });
  });
  it.each([
    [{ examDate: "", hoursPerDay: "2" }, "examDate", "Choose your exam date"],
    [{ examDate: "2027-01-04", hoursPerDay: "2" }, "examDate", "The exam date must be after today"],
    [{ examDate: "2028-06-01", hoursPerDay: "2" }, "examDate", "Choose a date within the next year"],
    [{ examDate: "2027-01-20", hoursPerDay: "0" }, "hoursPerDay", "At least half an hour a day"],
    [{ examDate: "2027-01-20", hoursPerDay: "20" }, "hoursPerDay", "At most 16 hours a day"],
  ] as const)("rejects %o", (raw, field, message) => {
    const result = validateSetup(raw, TODAY);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors[field]).toBe(message);
  });
});
