import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { PlanTask } from "@/lib/plan";

import { PlanView } from "./plan-view";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh }) }));
vi.mock("@/lib/supabase/client", () => ({ createClient: vi.fn() }));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const TODAY = "2027-01-06";
const t = (id: string, date: string, extra: Partial<PlanTask> = {}): PlanTask => ({
  id, date, minutes: 60, kind: "study", reason: "asked in 4 of the last 5 papers", done: false,
  topic: `Topic ${id}`, subject: "BCS501", ...extra,
});
const tasks = [t("a", "2027-01-05"), t("b", TODAY), t("c", TODAY, { kind: "pyq", topic: null, minutes: 30 }), t("d", "2027-01-08")];

describe("PlanView", () => {
  it("lists today's tasks with their reasons and total time", () => {
    render(<PlanView tasks={tasks} today={TODAY} planId="p" notes={[]} />);
    expect(screen.getByText("1 h 30 min planned today")).toBeTruthy();
    expect(screen.getByText(/Study: Topic b/)).toBeTruthy();
    expect(screen.getByText(/Past papers: BCS501 past papers/)).toBeTruthy();
    expect(screen.getAllByText(/asked in 4 of the last 5 papers/).length).toBe(2);
  });

  it("ticking a task saves it; a failed save is undone", async () => {
    const setDone = vi.fn().mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    render(<PlanView tasks={tasks} today={TODAY} planId="p" notes={[]} setDone={setDone} />);
    const box = screen.getByText(/Study: Topic b/).closest("label")!.querySelector("input") as HTMLInputElement;
    fireEvent.click(box);
    await waitFor(() => expect(setDone).toHaveBeenCalledWith("b", true));
    expect(box.checked).toBe(true);
    fireEvent.click(box);
    await waitFor(() => expect(box.checked).toBe(true));
    expect(screen.getByText(/Couldn't save that/)).toBeTruthy();
  });

  it("offers to replan missed tasks", async () => {
    const replan = vi.fn().mockResolvedValue(undefined);
    render(<PlanView tasks={tasks} today={TODAY} planId="p" notes={[]} replan={replan} />);
    expect(screen.getByText(/You missed 1 task/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Replan" }));
    await waitFor(() => expect(replan).toHaveBeenCalledWith("p"));
    expect(refresh).toHaveBeenCalled();
  });

  it("shows the next 7 days with free days and notes", () => {
    render(<PlanView tasks={tasks} today={TODAY} planId="p" notes={["BCS501: no time left for X (45 min)."]} />);
    fireEvent.click(screen.getByRole("tab", { name: "Next 7 days" }));
    expect(screen.getAllByText("Free").length).toBe(5); // tasks only on the 6th and 8th
    expect(screen.getByText(/today/)).toBeTruthy();
    expect(screen.getByText("Plan notes (1)")).toBeTruthy();
  });
});
