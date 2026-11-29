import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { AnswerGuide } from "./answer-guide";

afterEach(cleanup);

describe("AnswerGuide", () => {
  it("shows the full guide as numbered steps", () => {
    render(<AnswerGuide question="Explain the spiral model with a neat diagram." marks={10} />);
    expect(screen.getByText("How to answer · Explain with a diagram (10 marks)")).toBeTruthy();
    expect(screen.getAllByRole("listitem")).toHaveLength(5);
  });

  it("has a one-line compact form", () => {
    render(<AnswerGuide question="Define SRS." marks={2} compact />);
    expect(screen.getByText("How to answer: One-line definition → One example → 2–3 lines in total")).toBeTruthy();
  });
});
