import { describe, expect, it } from "vitest";

import { isProtectedPath, safeNextPath } from "./routes";

describe("isProtectedPath", () => {
  it.each(["/dashboard", "/dashboard/x", "/onboarding", "/subjects/abc/upload", "/admin/review", "/assistant", "/tutor", "/tutor/x", "/papers/abc", "/subjects/abc/pack"])(
    "protects %s",
    (p) => {
      expect(isProtectedPath(p)).toBe(true);
    },
  );
  it.each(["/", "/login", "/auth/callback", "/dashboards"])("leaves %s public", (p) => {
    expect(isProtectedPath(p)).toBe(false);
  });
});

describe("safeNextPath", () => {
  it("keeps same-site paths", () => {
    expect(safeNextPath("/onboarding")).toBe("/onboarding");
  });
  it.each([null, "", "https://evil.com", "//evil.com", "/\\evil.com", "dashboard"])(
    "falls back for %s",
    (next) => {
      expect(safeNextPath(next)).toBe("/dashboard");
    },
  );
});
