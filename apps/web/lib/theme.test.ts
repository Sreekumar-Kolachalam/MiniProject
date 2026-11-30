import { afterEach, describe, expect, it, vi } from "vitest";

import { applyTheme, resolveTheme, THEME_KEY, THEME_SCRIPT } from "./theme";

afterEach(() => {
  document.documentElement.className = "";
  document.documentElement.style.colorScheme = "";
  localStorage.clear();
  vi.unstubAllGlobals();
});

describe("resolveTheme", () => {
  it("uses the saved choice first", () => {
    expect(resolveTheme("dark", false)).toBe("dark");
    expect(resolveTheme("light", true)).toBe("light");
  });

  it("follows the device when nothing valid is saved", () => {
    expect(resolveTheme(null, true)).toBe("dark");
    expect(resolveTheme("purple", false)).toBe("light");
  });
});

describe("applyTheme", () => {
  it("sets and clears the dark class", () => {
    applyTheme("dark");
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    applyTheme("light");
    expect(document.documentElement.classList.contains("dark")).toBe(false);
    expect(document.documentElement.style.colorScheme).toBe("light");
  });
});

describe("THEME_SCRIPT (runs before the page paints)", () => {
  function run(prefersDark: boolean) {
    vi.stubGlobal("matchMedia", () => ({ matches: prefersDark }));
    new Function(THEME_SCRIPT)();
    return document.documentElement.classList.contains("dark");
  }

  it("applies the saved theme", () => {
    localStorage.setItem(THEME_KEY, "dark");
    expect(run(false)).toBe(true);
  });

  it("falls back to the device setting", () => {
    expect(run(true)).toBe(true);
    document.documentElement.className = "";
    expect(run(false)).toBe(false);
  });
});
