import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ModerationRow, type ModerationItem } from "./moderation-row";

vi.mock("@/lib/supabase/client", () => ({ createClient: vi.fn() }));
afterEach(cleanup);

const item: ModerationItem = {
  flag_id: "f1", target_type: "announcement", target_id: "a1", title: "Fake exam date",
  owner_id: "u1", owner_name: "Ravi", owner_banned: false, reports: 2, reasons: ["Fake or spam", "Wrong date or details"],
};

describe("ModerationRow", () => {
  it("shows what was reported and how often", () => {
    render(<ModerationRow item={item} actions={{ resolve: vi.fn(), ban: vi.fn() }} />);
    expect(screen.getByText(/announcement · reported 2×/)).toBeTruthy();
    expect(screen.getByText("Fake exam date")).toBeTruthy();
  });

  it("removes the announcement", async () => {
    const resolve = vi.fn().mockResolvedValue(true);
    render(<ModerationRow item={item} actions={{ resolve, ban: vi.fn() }} />);
    fireEvent.click(screen.getByRole("button", { name: "Remove announcement" }));
    await waitFor(() => expect(resolve).toHaveBeenCalledWith("f1", true));
    expect(await screen.findByText("Taken down")).toBeTruthy();
  });

  it("bans and unbans the author", async () => {
    const ban = vi.fn().mockResolvedValue(true);
    render(<ModerationRow item={item} actions={{ resolve: vi.fn(), ban }} />);
    fireEvent.click(screen.getByRole("button", { name: "Ban user" }));
    await waitFor(() => expect(ban).toHaveBeenCalledWith("u1", true));
    expect(await screen.findByRole("button", { name: "Unban user" })).toBeTruthy();
  });
});
