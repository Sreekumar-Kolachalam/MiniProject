import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { PlanNote } from "@/lib/plan-notes";

import { FromYourNotes } from "./from-your-notes";

vi.mock("@/lib/supabase/client", () => ({ createClient: vi.fn() }));
afterEach(cleanup);

const note: PlanNote = { noteId: "n1", title: "CN notes", filePath: "s/n1.pdf", status: "done", pageCount: 40 };
const question = "Explain the layers of TCP/IP protocol suite.";

describe("FromYourNotes", () => {
  it("shows the matching passage with its key words marked, and opens that page", () => {
    render(
      <FromYourNotes subjectId="s" question={question} note={note} topicPages={[11, 12]} pages={[{ pageNo: 12, text: "The TCP/IP suite has four layers." }, { pageNo: 13, text: "More." }]}>
        <button type="button">AI</button>
      </FromYourNotes>,
    );
    expect(screen.getByRole("heading").textContent).toContain("From your notes · CN notes");
    expect(screen.getByText(/Page 12, the closest match/)).toBeTruthy();
    expect([...document.querySelectorAll("mark")].map((m) => m.textContent)).toEqual(["TCP", "IP", "suite", "layers"]);
    expect(screen.getByRole("button", { name: "Open page 12" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Also see page 13" })).toBeTruthy();
    expect(screen.queryByText("Show the whole page")).toBeNull(); // a short page is shown whole
    expect(screen.getByRole("button", { name: "AI" })).toBeTruthy();
  });

  it("offers the whole page when only part of it is shown", () => {
    const text = Array.from({ length: 60 }, (_, i) => `Line ${i} on TCP/IP layers and more words here.`).join("\n");
    render(<FromYourNotes subjectId="s" question={question} note={note} topicPages={[]} pages={[{ pageNo: 4, text }]} />);
    expect(screen.getByText("Show the whole page")).toBeTruthy();
  });

  it("points to the topic's pages when no page answers the question closely", () => {
    render(<FromYourNotes subjectId="s" question={question} note={note} topicPages={[11, 12]} pages={[]} />);
    expect(screen.getByText(/No page answers this question closely. Your notes cover its topic on pages 11–12./)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Read pages 11–12" })).toBeTruthy();
  });

  it("says so when the notes don't cover it at all", () => {
    render(<FromYourNotes subjectId="s" question={question} note={note} topicPages={[]} pages={[]} />);
    expect(screen.getByText("No page in your notes answers this question. Use another source for it.")).toBeTruthy();
  });

  it("says the PDF is still being read, or couldn't be", () => {
    const { rerender } = render(<FromYourNotes subjectId="s" question={question} note={{ ...note, status: "processing" }} topicPages={[]} pages={[]} />);
    expect(screen.getByText("Still reading your PDF. Check back in a minute.")).toBeTruthy();
    rerender(<FromYourNotes subjectId="s" question={question} note={{ ...note, status: "failed" }} topicPages={[]} pages={[]} />);
    expect(screen.getByText(/couldn't read this PDF/)).toBeTruthy();
  });

  it("asks the student to pick a notes PDF when there is none", () => {
    render(<FromYourNotes subjectId="s" question={question} note={null} topicPages={[]} pages={[]} />);
    expect(screen.getByRole("link", { name: "pick a notes PDF for your plan" }).getAttribute("href")).toBe("/study/s");
  });
});
