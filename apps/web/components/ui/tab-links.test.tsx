import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { TabLinks } from "./tab-links";

afterEach(cleanup);

describe("TabLinks", () => {
  it("marks the current tab and works as plain links", () => {
    render(
      <TabLinks
        label="Notes"
        tabs={[
          { href: "?tab=browse", label: "Browse notes", active: true },
          { href: "?tab=share", label: "Share your notes", active: false },
        ]}
      />,
    );
    expect(screen.getByRole("navigation", { name: "Notes" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Browse notes" }).getAttribute("aria-current")).toBe("page");
    expect(screen.getByRole("link", { name: "Share your notes" }).getAttribute("href")).toBe("?tab=share");
  });
});
