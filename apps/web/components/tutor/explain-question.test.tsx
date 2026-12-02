import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ExplainQuestion } from "./explain-question";

vi.mock("@/lib/supabase/client", () => ({ createClient: vi.fn() }));
afterEach(cleanup);

const reply = (extra = {}) => ({ available: true, text: "## Exam answer\nPoints.\nCheck: why?", reason: null, chat_id: "c1", level_label: "Just starting", check: null, ...extra });

describe("ExplainQuestion (#14)", () => {
  it("one click shows the exam answer, the check question and a link to continue in chat", async () => {
    const explain = vi.fn().mockResolvedValue(reply());
    render(<ExplainQuestion questionId="q1" explain={explain} />);
    fireEvent.click(screen.getByRole("button", { name: /Answer & explain with AI/ }));
    expect(await screen.findByRole("heading", { name: "Exam answer" })).toBeTruthy();
    expect(screen.getByText("why?")).toBeTruthy();
    expect(screen.getByRole("link", { name: /Continue in chat/ }).getAttribute("href")).toBe("/tutor?chat=c1");
    expect(screen.getByText(/explained for your level \(just starting\)/)).toBeTruthy();
    expect(explain).toHaveBeenCalledWith("q1");
  });

  it("shows the AI's bold text and bullet points formatted, not as ** marks", async () => {
    const explain = vi.fn().mockResolvedValue(reply({ text: "**Process** means steps.\n- *Plan*\n- Code" }));
    render(<ExplainQuestion questionId="q1" explain={explain} />);
    fireEvent.click(screen.getByRole("button", { name: /Answer & explain with AI/ }));
    expect((await screen.findByText("Process")).tagName).toBe("STRONG");
    expect(screen.getByText("Plan").tagName).toBe("EM");
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    expect(document.body.textContent).not.toContain("**");
  });

  it("without AI it says why and links to the settings", async () => {
    render(<ExplainQuestion questionId="q1" explain={vi.fn().mockResolvedValue(reply({ available: false, text: null, reason: "Choose an AI in Settings to use this", chat_id: null }))} />);
    fireEvent.click(screen.getByRole("button", { name: /Answer & explain with AI/ }));
    expect(await screen.findByText(/Choose an AI in Settings/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "AI settings" })).toBeTruthy();
  });
});
