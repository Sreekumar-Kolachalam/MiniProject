import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { PackNote } from "@/lib/pack";

import { OpenFile } from "./open-file";
import { PaperView } from "./paper-view";
import { SubjectPack } from "./subject-pack";

vi.mock("@/lib/supabase/client", () => ({ createClient: vi.fn() }));
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const note = (over: Partial<PackNote>): PackNote => ({
  id: "n1", title: "Module 1 notes", file_path: "s/n1.pdf", score: 4, is_mine: false, contributor: "Asha",
  by_teacher: false, covers: "module", unit_no: 1, topic_name: null, ...over,
});

describe("SubjectPack (#19)", () => {
  it("lists notes per module, asks for notes where there are none, and lists the papers", () => {
    render(
      <SubjectPack
        subjectId="s"
        modules={[
          { unitNo: 1, title: "Intro", notes: [note({ by_teacher: true }), note({ id: "n2", title: "COCOMO", covers: "topic", topic_name: "COCOMO" })] },
          { unitNo: 2, title: "Agile", notes: [] },
        ]}
        subjectNotes={[note({ id: "n3", title: "All of it", covers: "subject", unit_no: null, is_mine: true })]}
        papers={[{ id: "p1", label: "2026 regular exam", questions: 42, byTeacher: false }]}
      />,
    );
    const m1 = screen.getByRole("region", { name: "Module 1" });
    expect(within(m1).getByText("By teacher")).toBeTruthy();
    expect(within(m1).getByText(/Topic: COCOMO · by Asha · 4 votes/)).toBeTruthy();
    expect(within(screen.getByRole("region", { name: "Module 2" })).getByRole("link", { name: "Share yours" }).getAttribute("href")).toBe("/subjects/s/notes?tab=share");
    expect(within(screen.getByRole("region", { name: "Whole subject" })).getByText(/Whole subject · yours/)).toBeTruthy();
    expect(screen.getByRole("link", { name: /2026 regular exam/ }).getAttribute("href")).toBe("/papers/p1");
  });

  it("says so when there are no papers yet", () => {
    render(<SubjectPack subjectId="s" modules={[]} subjectNotes={[]} papers={[]} />);
    expect(screen.getByRole("link", { name: "Upload one" }).getAttribute("href")).toBe("/subjects/s/upload");
  });
});

describe("OpenFile", () => {
  it("fetches the file only when tapped", async () => {
    const tab = { location: { href: "" }, close: vi.fn() };
    vi.spyOn(window, "open").mockReturnValue(tab as unknown as Window);
    const sign = vi.fn().mockResolvedValue("https://files/n1.pdf?token=t");
    render(<OpenFile filePath="s/n1.pdf" sign={sign} />);
    expect(sign).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Open" }));
    await waitFor(() => expect(tab.location.href).toBe("https://files/n1.pdf?token=t"));
  });

  it("says so when the file can't be opened", async () => {
    vi.spyOn(window, "open").mockReturnValue({ location: { href: "" }, close: vi.fn() } as unknown as Window);
    render(<OpenFile filePath="s/n1.pdf" sign={vi.fn().mockResolvedValue(null)} />);
    fireEvent.click(screen.getByRole("button", { name: "Open" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Couldn't open the file.");
  });
});

describe("PaperView", () => {
  it("shows each module with OR between its questions, marks and links", () => {
    render(
      <PaperView
        modules={[{
          moduleNo: 1,
          questions: [
            { qNo: "1", parts: [{ id: "a", q_no: "1", part: "a", text: "Define software.", marks: 10, module_no: 1 }, { id: "b", q_no: "1", part: "b", text: "", marks: 10, module_no: 1 }] },
            { qNo: "2", parts: [{ id: "c", q_no: "2", part: null, text: "Explain XP.", marks: 20, module_no: 1 }] },
          ],
        }]}
      />,
    );
    const mod = screen.getByRole("region", { name: "Module 1" });
    expect(within(mod).getByText("OR")).toBeTruthy();
    expect(within(mod).getByText("Total 20 marks")).toBeTruthy();
    expect(within(mod).getByRole("link", { name: "Define software." }).getAttribute("href")).toBe("/questions/a");
    expect(within(mod).getByText("(text not readable in the scan)")).toBeTruthy();
  });
});
