import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import Home from "./page";

afterEach(cleanup);

describe("Home page", () => {
  it("shows the product name", () => {
    render(<Home />);
    expect(
      screen.getByRole("heading", { level: 1, name: "StudyPilot" }),
    ).toBeTruthy();
  });
});
