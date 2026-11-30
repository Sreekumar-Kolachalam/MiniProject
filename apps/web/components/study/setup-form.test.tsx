import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { addDays, todayIST } from "@/lib/plan";

import { SetupForm, type SetupUnit } from "./setup-form";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh: vi.fn() }) }));
vi.mock("@/lib/supabase/client", () => ({ createClient: vi.fn() }));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const units: SetupUnit[] = [
  { unitNo: 5, title: "Estimation", topics: [{ id: "t1", name: "Empirical Estimation Models" }] },
];

describe("SetupForm", () => {
  it("rejects a past exam date and does not save", () => {
    const save = vi.fn();
    render(<SetupForm subjectId="s" units={units} initialExamDate="2000-01-01" initialConfidence={{}} save={save} />);
    fireEvent.click(screen.getByRole("button", { name: "Make my plan" }));
    expect(screen.getByText("The exam date must be after today")).toBeTruthy();
    expect(save).not.toHaveBeenCalled();
  });

  it("saves exam, hours and confidence, then opens the plan", async () => {
    const save = vi.fn().mockResolvedValue(null);
    const exam = addDays(todayIST(), 10);
    render(<SetupForm subjectId="s" units={units} initialExamDate={exam} initialConfidence={{ t1: 2 }} save={save} />);
    fireEvent.change(screen.getByLabelText("Hours you can study a day"), { target: { value: "3" } });
    fireEvent.change(screen.getByLabelText(/Empirical Estimation Models/), { target: { value: "4" } });
    fireEvent.click(screen.getByRole("button", { name: "Make my plan" }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/study/s"));
    expect(save).toHaveBeenCalledWith({ subjectId: "s", examDate: exam, hoursPerDay: 3, confidence: { t1: 4 } });
  });

  it("shows a save error instead of leaving the page", async () => {
    const save = vi.fn().mockResolvedValue("Could not save the exam date.");
    render(<SetupForm subjectId="s" units={units} initialExamDate={addDays(todayIST(), 5)} initialConfidence={{}} save={save} />);
    fireEvent.click(screen.getByRole("button", { name: "Make my plan" }));
    expect(await screen.findByText("Could not save the exam date.")).toBeTruthy();
    expect(push).not.toHaveBeenCalled();
  });
});
