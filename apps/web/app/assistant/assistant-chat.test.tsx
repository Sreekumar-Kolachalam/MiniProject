import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { AssistantChat } from "./assistant-chat";

vi.mock("@/lib/supabase/client", () => ({ createClient: vi.fn() }));
afterEach(cleanup);

function askWith(answer: object) {
  return vi.fn().mockResolvedValue(answer);
}

describe("AssistantChat", () => {
  it("shows the answer with numbered sources and dates", async () => {
    const ask = askWith({
      known: true, answer: "The principal of the institute is Dr. Meera Rao.", mode: "search",
      sources: [{ kind: "document", title: "About the institute", last_updated: "2026-07-01", source_url: "https://x.example/about", snippet: "" }],
    });
    render(<AssistantChat ask={ask} />);
    fireEvent.change(screen.getByLabelText("Your question"), { target: { value: "Who is the principal?" } });
    fireEvent.click(screen.getByRole("button", { name: "Ask" }));
    expect(await screen.findByText("The principal of the institute is Dr. Meera Rao.")).toBeTruthy();
    const link = screen.getByRole("link", { name: "About the institute · updated 1 Jul 2026" });
    expect(link.getAttribute("href")).toBe("https://x.example/about");
    expect(ask).toHaveBeenCalledWith("Who is the principal?");
  });

  it("shows 'I don't know' without sources", async () => {
    render(<AssistantChat ask={askWith({ known: false, answer: "I don't know. Please ask the exam section.", mode: "search", sources: [] })} />);
    fireEvent.change(screen.getByLabelText("Your question"), { target: { value: "Wi-Fi password?" } });
    fireEvent.click(screen.getByRole("button", { name: "Ask" }));
    expect(await screen.findByText("I don't know. Please ask the exam section.")).toBeTruthy();
    expect(screen.queryByRole("list", { name: "Sources" })).toBeNull();
  });

  it("does not send questions shorter than 3 characters", () => {
    const ask = vi.fn();
    render(<AssistantChat ask={ask} />);
    fireEvent.change(screen.getByLabelText("Your question"), { target: { value: "hi" } });
    fireEvent.click(screen.getByRole("button", { name: "Ask" }));
    expect(ask).not.toHaveBeenCalled();
  });

  it("asks the question from the link once (form sent before the page was ready)", async () => {
    const ask = askWith({ known: false, answer: "I don't know. Please ask the exam section.", mode: "search", sources: [] });
    render(<AssistantChat ask={ask} initialQuestion="What is the Wi-Fi password?" />);
    expect(await screen.findByText("What is the Wi-Fi password?")).toBeTruthy();
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it("still works as a plain form: the box is named q and sends to /assistant", () => {
    render(<AssistantChat ask={vi.fn()} />);
    const input = screen.getByLabelText("Your question") as HTMLInputElement;
    expect(input.name).toBe("q");
    expect(input.form?.getAttribute("action")).toBe("/assistant");
    expect(input.form?.getAttribute("method")).toBe("get");
  });
});

describe("AssistantChat: unconfirmed announcements (change request #12)", () => {
  it("tags unconfirmed sources", async () => {
    const ask = askWith({
      known: true, answer: "Unconfirmed announcement: check before relying on it. The library is open till 10 pm.", mode: "search",
      sources: [{ kind: "announcement", title: "Library open late", last_updated: "2026-12-01", source_url: null, snippet: "", unconfirmed: true }],
    });
    render(<AssistantChat ask={ask} />);
    fireEvent.change(screen.getByLabelText("Your question"), { target: { value: "Is the library open late?" } });
    fireEvent.click(screen.getByRole("button", { name: "Ask" }));
    expect(await screen.findByText("Unconfirmed")).toBeTruthy();
    expect(screen.getByText(/check before relying on it/)).toBeTruthy();
  });
});
