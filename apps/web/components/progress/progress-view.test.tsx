import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { CheckinRow } from "@/lib/progress";

import { LineChart } from "./line-chart";
import { ProgressView } from "./progress-view";
import { ShareProgress } from "./share-progress";

vi.mock("@/lib/supabase/client", () => ({ createClient: vi.fn() }));
afterEach(cleanup);

const row = (day: number, actual: number, topic = "Spiral model", id = "t1"): CheckinRow => ({
  topic_id: id, topic, subject: "BCS501", kind: day === 1 ? "study" : "revision",
  planned_minutes: 60, actual_minutes: actual, understanding: 3, created_at: `2026-12-0${day}T10:00:00Z`,
});

describe("ProgressView (change request #16)", () => {
  it("shows the teacher's example as 50% faster, with a chart and summary", () => {
    render(<ProgressView checkins={[row(1, 60), row(3, 30)]} checks={[]} />);
    expect(screen.getByText("60 → 30 min, 50% faster")).toBeTruthy();
    expect(screen.getByRole("img", { name: "Minutes per session: Spiral model" })).toBeTruthy();
    expect(screen.getByText("Improving")).toBeTruthy();
  });

  it("switching topic shows that topic's sessions", () => {
    render(<ProgressView checkins={[row(1, 60), row(3, 30), row(2, 45, "COCOMO", "t2")]} checks={[]} />);
    fireEvent.change(screen.getByRole("combobox", { name: "Topic" }), { target: { value: "t2" } });
    expect(screen.getByRole("img", { name: "Minutes per session: COCOMO" })).toBeTruthy();
    expect(screen.getByText(/One session so far/)).toBeTruthy();
  });

  it("explains how to get graphs when there is nothing yet", () => {
    render(<ProgressView checkins={[]} checks={[]} />);
    expect(screen.getByText("No progress to show yet.")).toBeTruthy();
  });
});

describe("LineChart", () => {
  it("labels the latest value and lists every point in a table", () => {
    render(<LineChart title="Pace" unit="×" points={[{ label: "1 Dec", value: 2 }, { label: "3 Dec", value: 1.7 }]} />);
    expect(screen.getAllByText("1.7×")).toHaveLength(2); // the end label and the table
    expect(screen.getAllByRole("row")).toHaveLength(3);
  });

  it("shows a tooltip when a point is focused", () => {
    render(<LineChart title="Minutes" points={[{ label: "1 Dec", value: 60, detail: "Study: 60 min" }]} />);
    fireEvent.focus(screen.getByLabelText("1 Dec: Study: 60 min"));
    expect(screen.getByRole("status").textContent).toContain("Study: 60 min");
  });
});

describe("ShareProgress", () => {
  it("is off by default and turning it on is saved", async () => {
    const save = vi.fn().mockResolvedValue(true);
    render(<ShareProgress initial={false} save={save} />);
    const box = screen.getByRole("checkbox", { name: /Share my progress with my teachers/ }) as HTMLInputElement;
    expect(box.checked).toBe(false);
    fireEvent.click(box);
    await waitFor(() => expect(save).toHaveBeenCalledWith(true));
    expect(await screen.findByText("Your teachers can now see these graphs.")).toBeTruthy();
  });

  it("goes back if saving fails", async () => {
    const save = vi.fn().mockResolvedValue(false);
    render(<ShareProgress initial={true} save={save} />);
    fireEvent.click(screen.getByRole("checkbox"));
    expect(await screen.findByText("Couldn't save. Try again.")).toBeTruthy();
    expect((screen.getByRole("checkbox") as HTMLInputElement).checked).toBe(true);
  });
});
