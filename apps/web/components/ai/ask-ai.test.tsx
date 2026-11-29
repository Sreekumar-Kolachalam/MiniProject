import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { AiAnswer } from "@/lib/ai-features";

import { AskAi } from "./ask-ai";

vi.mock("@/lib/supabase/client", () => ({ createClient: vi.fn() }));
afterEach(cleanup);

const feature = { kind: "topic", body: { topic_id: "t1" } } as const;
const base: AiAnswer = { available: true, text: null, reason: null, cached: false, sources: [] };

describe("AskAi", () => {
  it("shows the AI answer with its sources", async () => {
    const ask = vi.fn().mockResolvedValue({
      ...base,
      text: "COCOMO estimates effort [1].",
      sources: [{ kind: "question", title: "Explain COCOMO II model.", source: "paper", year: 2025 }],
    });
    render(<AskAi label="Explain simply" feature={feature} ask={ask} />);
    fireEvent.click(screen.getByRole("button", { name: "Explain simply" }));
    expect(await screen.findByText("COCOMO estimates effort [1].")).toBeTruthy();
    expect(screen.getByText("[1] Explain COCOMO II model. (paper, 2025)")).toBeTruthy();
    expect(ask).toHaveBeenCalledWith(feature);
  });

  it("explains why when AI is not available", async () => {
    const ask = vi.fn().mockResolvedValue({ ...base, available: false, reason: "You have used today's 20 AI requests" });
    render(<AskAi label="Explain simply" feature={feature} ask={ask} />);
    fireEvent.click(screen.getByRole("button", { name: "Explain simply" }));
    expect(await screen.findByText("You have used today's 20 AI requests")).toBeTruthy();
  });

  it("shows an error instead of crashing when the service is down", async () => {
    const ask = vi.fn().mockRejectedValue(new Error("AI service down"));
    render(<AskAi label="Explain simply" feature={feature} ask={ask} />);
    fireEvent.click(screen.getByRole("button", { name: "Explain simply" }));
    expect((await screen.findByRole("alert")).textContent).toBe("AI service down");
  });
});
