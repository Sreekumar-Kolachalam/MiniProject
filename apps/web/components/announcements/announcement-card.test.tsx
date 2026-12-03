import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { Announcement } from "@/lib/announcements";

import { AnnouncementCard } from "./announcement-card";

vi.mock("@/lib/supabase/client", () => ({ createClient: vi.fn() }));
afterEach(cleanup);

const item = (extra: Partial<Announcement> = {}): Announcement => ({
  id: "a1", title: "IA-2 on 12/12", body: null, deadline: "2026-12-12T18:29:00Z", source: "class", kind: "test",
  state: "unverified", subject_code: "BCS501", is_mine: false, upvotes: 4, downvotes: 0, my_vote: null, ...extra,
});
const actions = () => ({ vote: vi.fn().mockResolvedValue(true), report: vi.fn().mockResolvedValue(true) });

describe("AnnouncementCard (change request #8: types and up/down votes)", () => {
  it("shows the type, the trust badge and how many upvotes are still needed", () => {
    render(<AnnouncementCard item={item()} actions={actions()} />);
    expect(screen.getByText("Test / exam")).toBeTruthy();
    expect(screen.getByText("Unconfirmed")).toBeTruthy();
    expect(screen.getByText("4/5 upvotes to confirm")).toBeTruthy();
    expect(screen.getByText(/^On:/)).toBeTruthy();
  });

  it("the fifth upvote makes it confirmed", async () => {
    const a = actions();
    render(<AnnouncementCard item={item()} actions={a} />);
    fireEvent.click(screen.getByRole("button", { name: "This is true (4)" }));
    await waitFor(() => expect(a.vote).toHaveBeenCalledWith("a1", 1, false));
    expect(await screen.findByText("Confirmed by classmates")).toBeTruthy();
    expect(screen.getByRole("button", { name: "This is true (5)" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("pressing the same arrow again removes the vote; the other arrow switches it", async () => {
    const a = actions();
    render(<AnnouncementCard item={item({ upvotes: 1, my_vote: 1 })} actions={a} />);
    fireEvent.click(screen.getByRole("button", { name: "This is true (1)" }));
    await waitFor(() => expect(a.vote).toHaveBeenLastCalledWith("a1", null, true));
    fireEvent.click(await screen.findByRole("button", { name: "This is false (0)" }));
    await waitFor(() => expect(a.vote).toHaveBeenLastCalledWith("a1", -1, false));
    expect(await screen.findByRole("button", { name: "This is false (1)" })).toBeTruthy();
  });

  it("enough downvotes mark it disputed and keep it off plans", async () => {
    const a = actions();
    render(<AnnouncementCard item={item({ upvotes: 0, downvotes: 2 })} actions={a} />);
    fireEvent.click(screen.getByRole("button", { name: "This is false (2)" }));
    expect(await screen.findByText("Disputed")).toBeTruthy();
    expect(screen.getByText(/Not added to plans/)).toBeTruthy();
  });

  it("keeps the old vote when saving fails", async () => {
    const a = { ...actions(), vote: vi.fn().mockResolvedValue(false) };
    render(<AnnouncementCard item={item()} actions={a} />);
    fireEvent.click(screen.getByRole("button", { name: "This is true (4)" }));
    expect(await screen.findByText("Couldn't save your vote. Try again.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "This is true (4)" })).toBeTruthy();
  });

  it("authors can't vote on or report their own post", () => {
    render(<AnnouncementCard item={item({ is_mine: true })} actions={actions()} />);
    expect((screen.getByRole("button", { name: "This is true (4)" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByText("Report")).toBeNull();
    expect(screen.getByText("Your post")).toBeTruthy();
  });

  it("official posts carry the official badge and need no votes", () => {
    render(<AnnouncementCard item={item({ state: "official" })} actions={actions()} />);
    expect(screen.getByText("Official")).toBeTruthy();
    expect((screen.getByRole("button", { name: "This is false (0)" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("posts without a date show no date block or date line", () => {
    render(<AnnouncementCard item={item({ kind: "notice", deadline: null })} actions={actions()} />);
    expect(screen.getByText("General notice")).toBeTruthy();
    expect(screen.queryByText(/^Date:/)).toBeNull();
  });

  it("a teacher's post says BY TEACHER, is confirmed and has no voting (change request #17)", () => {
    render(<AnnouncementCard item={item({ by_teacher: true, state: "official" })} actions={actions()} />);
    expect(screen.getByText("By teacher")).toBeTruthy();
    expect(screen.queryByText("4/5 upvotes to confirm")).toBeNull();
    expect((screen.getByRole("button", { name: "This is true (4)" }) as HTMLButtonElement).disabled).toBe(true);
  });
});
