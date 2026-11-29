import { describe, expect, it } from "vitest";

import { HEAT_STEPS, heatColor, heatTextClass, matrixMax, trendLists, type TopicRow } from "./analysis";

describe("heatmap colours", () => {
  it("is transparent for zero and darkens with marks", () => {
    expect(heatColor(0, 20)).toBe("transparent");
    expect(heatColor(1, 20)).toBe(HEAT_STEPS[0]);
    expect(heatColor(20, 20)).toBe(HEAT_STEPS[5]);
    expect(HEAT_STEPS.indexOf(heatColor(10, 20))).toBeGreaterThan(HEAT_STEPS.indexOf(heatColor(4, 20)));
  });
  it("uses light text on dark cells", () => {
    expect(heatTextClass(HEAT_STEPS[0])).toBe("text-foreground");
    expect(heatTextClass(HEAT_STEPS[5])).toBe("text-white");
  });
  it("finds the matrix maximum", () => {
    expect(matrixMax({ a: { p1: 5, p2: 20 }, b: { p1: 10 } })).toBe(20);
    expect(matrixMax({})).toBe(0);
  });
});

describe("trendLists", () => {
  it("splits rising and falling topics", () => {
    const t = (name: string, trend: string): TopicRow => ({
      topic_id: name, name, unit_no: 1, papers: 1, in_last_n: 1, marks_per_paper: 1, trend,
    });
    const { rising, falling } = trendLists([t("a", "rising"), t("b", "steady"), t("c", "falling")]);
    expect(rising.map((x) => x.name)).toEqual(["a"]);
    expect(falling.map((x) => x.name)).toEqual(["c"]);
  });
});
