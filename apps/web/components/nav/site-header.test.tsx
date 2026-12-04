import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

let pathname = "/dashboard";
vi.mock("next/navigation", () => ({ usePathname: () => pathname }));

import { SiteHeader } from "./site-header";

afterEach(cleanup);

describe("SiteHeader", () => {
  it("shows the main places, the theme switch and the account menu when signed in", () => {
    pathname = "/study/abc";
    render(<SiteHeader />);
    const nav = screen.getByRole("navigation", { name: "Main" });
    const links = within(nav).getAllByRole("link").map((l) => l.textContent);
    expect(links).toEqual(["Study for exam", "AI Tutor", "Progress", "Announcements", "Search", "Uploads", "Ask the college"]);
    expect(within(nav).getByRole("link", { name: "Study for exam" }).getAttribute("aria-current")).toBe("page");
    expect(within(nav).getByRole("link", { name: "Search" }).getAttribute("aria-current")).toBeNull();
    expect(screen.getByRole("button", { name: /Switch to the/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Account and settings" })).toBeTruthy();
  });

  it("shows only the logo and theme switch on the login page", () => {
    pathname = "/login";
    render(<SiteHeader />);
    expect(screen.queryByRole("navigation", { name: "Main" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Account and settings" })).toBeNull();
    expect(screen.getByRole("link", { name: "StudyPilot home" }).getAttribute("href")).toBe("/");
  });
});
