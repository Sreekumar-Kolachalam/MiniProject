import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { Announcement } from "@/lib/announcements";

import { AnnouncementCard } from "./announcement-card";

vi.mock("@/lib/supabase/client", () => ({ createClient: vi.fn() }));
afterEach(cleanup);

const item = (extra: Partial<Announcement> = {}): Announcement => ({
  id: "a1", title: "IA-2 on 12/12", body: null, deadline: "2026-12-12T18:29:00Z", source: "class",
  state: "unverified", subject_code: "BCS501", is_mine: false, confirmations: 2, confirmed_by_me: false, ...extra,
});
const actions = () => ({ confirm: vi.fn().mockResolvedValue(true), report: vi.fn().mockResolvedValue(true) });

describe("AnnouncementCard", () => {
  it("shows an unconfirmed deadline as unconfirmed", () => {
    render(<AnnouncementCard item={item()} actions={actions()} />);
    expect(screen.getByText("Unconfirmed")).toBeTruthy();
    expect(screen.getByText("(unconfirmed)")).toBeTruthy();
    expect(screen.getByText("2/3 classmates confirmed")).toBeTruthy();
  });

  it("the third confirmation makes it confirmed", async () => {
    const a = actions();
    render(<AnnouncementCard item={item()} actions={a} />);
    fireEvent.click(screen.getByRole("button", { name: "I can confirm this" }));
    await waitFor(() => expect(a.confirm).toHaveBeenCalledWith("a1"));
    expect(await screen.findByText("Confirmed by classmates")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "I can confirm this" })).toBeNull();
  });

  it("authors can't confirm or report their own post", () => {
    render(<AnnouncementCard item={item({ is_mine: true })} actions={actions()} />);
    expect(screen.queryByRole("button", { name: "I can confirm this" })).toBeNull();
    expect(screen.queryByText("Report")).toBeNull();
  });

  it("official posts carry the official badge", () => {
    render(<AnnouncementCard item={item({ state: "official" })} actions={actions()} />);
    expect(screen.getByText("Official")).toBeTruthy();
  });
});
