import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ usePathname: () => "/dashboard" }));
vi.mock("@/lib/supabase/client", () => ({ createClient: vi.fn() }));

import { AccountMenu } from "./account-menu";

afterEach(cleanup);

function openMenu() {
  render(<AccountMenu />);
  const button = screen.getByRole("button", { name: "Account and settings" });
  fireEvent.click(button);
  return button;
}

describe("AccountMenu (the dashboard's bottom links, now in the top bar)", () => {
  it("is closed until clicked", () => {
    render(<AccountMenu />);
    expect(screen.queryByRole("navigation", { name: "Account" })).toBeNull();
    expect(screen.getByRole("button", { name: "Account and settings" }).getAttribute("aria-expanded")).toBe("false");
  });

  it("lists settings, subjects, college, privacy, feedback and log out", () => {
    const button = openMenu();
    expect(button.getAttribute("aria-expanded")).toBe("true");
    const menu = screen.getByRole("navigation", { name: "Account" });
    const hrefs = within(menu).getAllByRole("link").map((l) => l.getAttribute("href"));
    expect(hrefs).toEqual(["/settings", "/onboarding/subjects", "/onboarding", "/privacy"]); // Grades page removed (4 Dec)
    expect(within(menu).getByRole("button", { name: /Send feedback/ })).toBeTruthy();
    const logout = within(menu).getByRole("button", { name: "Log out" });
    expect(logout.closest("form")?.getAttribute("action")).toBe("/auth/signout");
  });

  it("closes when a link is chosen, with Escape, or by clicking elsewhere", () => {
    const button = openMenu();
    fireEvent.click(screen.getByRole("link", { name: /Settings/ }));
    expect(screen.queryByRole("navigation", { name: "Account" })).toBeNull();
    fireEvent.click(button);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("navigation", { name: "Account" })).toBeNull();
    fireEvent.click(button);
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole("navigation", { name: "Account" })).toBeNull();
  });

  it("opens the feedback form inside the menu, with a way back", () => {
    openMenu();
    fireEvent.click(screen.getByRole("button", { name: /Send feedback/ }));
    expect(screen.getByLabelText("What should we improve?")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Back/ }));
    expect(screen.getByRole("navigation", { name: "Account" })).toBeTruthy();
  });
});
