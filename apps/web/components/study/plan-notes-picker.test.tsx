import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { PlanNotesPicker } from "./plan-notes-picker";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh, push: vi.fn(), replace: vi.fn() }) }));
vi.mock("@/lib/supabase/client", () => ({ createClient: vi.fn() }));
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const options = [
  { id: "n1", title: "Module notes", byTeacher: true, mine: false },
  { id: "n2", title: "My notes", byTeacher: false, mine: true },
];

describe("PlanNotesPicker (#22)", () => {
  it("saves the chosen PDF for this subject", async () => {
    const save = vi.fn().mockResolvedValue(null);
    const read = vi.fn().mockResolvedValue(undefined);
    render(<PlanNotesPicker subjectId="s1" choice={null} options={options} save={save} read={read} />);
    expect(screen.getByRole("option", { name: "Module notes · By teacher" })).toBeTruthy();
    expect(screen.getByRole("option", { name: "My notes · yours" })).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Notes PDF"), { target: { value: "n2" } });
    fireEvent.click(screen.getByRole("button", { name: "Use these notes" }));
    await waitFor(() => expect(save).toHaveBeenCalledWith("s1", "n2"));
    await waitFor(() => expect(read).toHaveBeenCalledWith("n2")); // the AI service reads it
    expect(refresh).toHaveBeenCalled();
  });

  it("shows how far the reading got and can stop using the PDF", async () => {
    const save = vi.fn().mockResolvedValue(null);
    const read = vi.fn().mockResolvedValue(undefined);
    const choice = { noteId: "n1", title: "Module notes", filePath: "s1/a.pdf", status: "queued" as const, pageCount: null };
    render(<PlanNotesPicker subjectId="s1" choice={choice} options={options} save={save} read={read} />);
    expect(read).toHaveBeenCalledWith("n1"); // still waiting: reading starts on its own
    expect(screen.getByRole("status").textContent).toMatch(/Reading your PDF/);
    expect((screen.getByRole("button", { name: "Use these notes" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Stop using" }));
    await waitFor(() => expect(save).toHaveBeenCalledWith("s1", null));
  });

  it("says what went wrong when saving fails", async () => {
    const save = vi.fn().mockResolvedValue("Couldn't save. Try again.");
    const read = vi.fn();
    render(<PlanNotesPicker subjectId="s1" choice={null} options={options} save={save} read={read} />);
    fireEvent.change(screen.getByLabelText("Notes PDF"), { target: { value: "n1" } });
    fireEvent.click(screen.getByRole("button", { name: "Use these notes" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Couldn't save. Try again.");
    expect(refresh).not.toHaveBeenCalled();
    expect(read).not.toHaveBeenCalled();
  });

  it("starts reading a PDF only once while the page is open", async () => {
    const read = vi.fn().mockResolvedValue(undefined);
    const save = vi.fn().mockResolvedValue(null);
    const queued = { noteId: "n2", title: "My notes", filePath: "s1/b.pdf", status: "queued" as const, pageCount: null };
    const { rerender } = render(<PlanNotesPicker subjectId="s1" choice={null} options={options} save={save} read={read} />);
    fireEvent.change(screen.getByLabelText("Notes PDF"), { target: { value: "n2" } });
    fireEvent.click(screen.getByRole("button", { name: "Use these notes" }));
    await waitFor(() => expect(read).toHaveBeenCalledTimes(1));
    rerender(<PlanNotesPicker subjectId="s1" choice={queued} options={options} save={save} read={read} />); // after refresh
    expect(read).toHaveBeenCalledTimes(1);
  });

  it("does not restart a PDF that is already read or being read", () => {
    const read = vi.fn();
    const base = { noteId: "n1", title: "Module notes", filePath: "s1/a.pdf", pageCount: 4 };
    render(<PlanNotesPicker subjectId="s1" choice={{ ...base, status: "done" }} options={options} read={read} />);
    cleanup();
    render(<PlanNotesPicker subjectId="s1" choice={{ ...base, status: "processing" }} options={options} read={read} />);
    expect(read).not.toHaveBeenCalled();
  });

  it("points to uploading when there are no PDFs", () => {
    render(<PlanNotesPicker subjectId="s1" choice={null} options={[]} />);
    expect(screen.getByRole("link", { name: "Upload yours" }).getAttribute("href")).toBe("/subjects/s1/notes?tab=share");
  });
});
