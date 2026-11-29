import { describe, expect, it } from "vitest";

import { commandWord, guideFor } from "./answer-guide";

describe("commandWord", () => {
  it.each([
    ["Define software engineering.", "define"],
    ["What is agility?", "define"],
    ["Differentiate between verification and validation.", "differentiate"],
    ["Compare waterfall and spiral models.", "differentiate"],
    ["Explain the waterfall model with a neat diagram.", "illustrate"],
    ["Illustrate the UML use case diagram for safe-home.", "illustrate"],
    ["Write a short note on SCRUM.", "note"],
    ["Estimate the effort for a 32 KLOC project using basic COCOMO.", "numerical"],
    ["List the principles of agile development.", "list"],
    ["Explain COCOMO II model.", "explain"],
  ])("%s -> %s", (q, word) => {
    expect(commandWord(q)).toBe(word);
  });

  it("a long answer wins over 'define' when the question also asks for a diagram or comparison", () => {
    expect(commandWord("Define process and explain the spiral model with a neat diagram.")).toBe("illustrate");
    expect(commandWord("What is the difference between XP and SCRUM?")).toBe("differentiate");
  });
});

describe("guideFor", () => {
  it("matches the architecture's examples", () => {
    expect(guideFor("Define SRS.", 2).steps).toEqual(["One-line definition", "One example", "2–3 lines in total"]);
    expect(guideFor("Differentiate XP and SCRUM.", 5).steps[1]).toBe("Comparison table with 4–5 points (same rows for both)");
    expect(guideFor("Explain spiral model with diagram.", 10).steps).toContain("Neat, labelled diagram");
    expect(guideFor("Calculate the effort for 20 KLOC.", 10).steps[0]).toBe("Given: list the values with units");
  });

  it("scales with marks", () => {
    expect(guideFor("Explain risk evaluation.", 10).steps).toHaveLength(5);
    expect(guideFor("Explain risk evaluation.", 5).steps).toHaveLength(3);
    expect(guideFor("Explain risk evaluation.", null).title).toBe("Explain (10 marks)");
  });
});
