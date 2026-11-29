import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { PaperStatusInfo } from "@/lib/ai";

import { friendlyReason, PaperStatusBadge, POLL_MS } from "./paper-status-badge";

vi.mock("@/lib/supabase/client", () => ({ createClient: vi.fn() }));

const info = (status: PaperStatusInfo["status"], extra: Partial<PaperStatusInfo> = {}) => ({
  paper_id: "p1",
  status,
  reason: null,
  job: null,
  ...extra,
});

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

async function tick(ms = 0) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

describe("PaperStatusBadge", () => {
  it("polls queued -> processing -> done and then stops", async () => {
    const load = vi
      .fn()
      .mockResolvedValueOnce(info("queued"))
      .mockResolvedValueOnce(info("processing"))
      .mockResolvedValueOnce(info("done"));
    render(<PaperStatusBadge paperId="p1" load={load} />);

    await tick();
    expect(screen.getByTestId("paper-status").textContent).toBe("Queued");
    await tick(POLL_MS);
    expect(screen.getByTestId("paper-status").textContent).toBe("Processing");
    await tick(POLL_MS);
    expect(screen.getByTestId("paper-status").textContent).toBe("Done");
    await tick(POLL_MS * 3);
    expect(load).toHaveBeenCalledTimes(3);
  });

  it("shows the reason when a paper needs review", async () => {
    const load = vi.fn().mockResolvedValue(info("review", { reason: "needs OCR" }));
    render(<PaperStatusBadge paperId="p1" load={load} />);
    await tick();
    expect(screen.getByTestId("paper-status").textContent).toBe("Needs review");
    expect(screen.getByText(/This looks like a scan/)).toBeTruthy();
  });

  it("keeps trying after a network error", async () => {
    const load = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValue(info("done"));
    render(<PaperStatusBadge paperId="p1" load={load} />);
    await tick();
    expect(screen.getByText("Reconnecting…")).toBeTruthy();
    await tick(POLL_MS);
    expect(screen.getByTestId("paper-status").textContent).toBe("Done");
  });
});

describe("friendlyReason", () => {
  it("asks for a clearer copy when a scan is unreadable", () => {
    expect(friendlyReason("unreadable - ask uploader for a clearer copy")).toMatch(/sharper photo or PDF/);
  });
  it("passes other reasons through", () => {
    expect(friendlyReason("Q1: parts add up to 18, expected 20")).toBe("Q1: parts add up to 18, expected 20");
  });
});
