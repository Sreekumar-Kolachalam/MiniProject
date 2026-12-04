import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { DestinationTiles } from "./destination-tiles";

afterEach(cleanup);

describe("DestinationTiles", () => {
  it("shows the seven main places (incl. the AI tutor, #14, progress, #16, and uploads) as tiles with a short description", () => {
    render(<DestinationTiles />);
    const study = screen.getByRole("link", { name: /Study for exam/ });
    expect(study.getAttribute("href")).toBe("/study");
    expect(study.textContent).toContain("day-by-day plan");
    expect(screen.getByRole("link", { name: /Ask the college/ }).getAttribute("href")).toBe("/assistant");
    expect(screen.getByRole("link", { name: /Progress/ }).getAttribute("href")).toBe("/progress"); // #16
    expect(screen.getByRole("link", { name: /Uploads/ }).getAttribute("href")).toBe("/uploads");
    expect(screen.getAllByRole("link")).toHaveLength(7);
  });
});
