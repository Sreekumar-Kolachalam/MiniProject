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
    expect((screen.getByRole("button", { name: "Ask" }) as HTMLButtonElement).disabled).toBe(true);
  });
});
