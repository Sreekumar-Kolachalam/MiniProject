import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { DestinationTiles } from "./destination-tiles";

afterEach(cleanup);

describe("DestinationTiles", () => {
  it("shows the four main places as tiles with a short description", () => {
    render(<DestinationTiles />);
    const plan = screen.getByRole("link", { name: /My plan/ });
    expect(plan.getAttribute("href")).toBe("/plan");
    expect(plan.textContent).toContain("What to study today");
    expect(screen.getByRole("link", { name: /Ask the college/ }).getAttribute("href")).toBe("/assistant");
    expect(screen.getAllByRole("link")).toHaveLength(4);
  });
});
