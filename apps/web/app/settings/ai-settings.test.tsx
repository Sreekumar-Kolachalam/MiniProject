import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { AI_PREFS_DEFAULT } from "@/lib/ai-features";

import { AiSettings } from "./ai-settings";

vi.mock("@/lib/supabase/client", () => ({ createClient: vi.fn() }));
afterEach(cleanup);

describe("AiSettings", () => {
  it("starts with everything off", () => {
    render(<AiSettings initial={AI_PREFS_DEFAULT} save={vi.fn()} />);
    expect((screen.getByLabelText(/Turn on AI features/) as HTMLInputElement).checked).toBe(false);
    expect((screen.getByLabelText(/Never send my content/) as HTMLInputElement).checked).toBe(false);
  });

  it("saves the student's choices", async () => {
    const save = vi.fn().mockResolvedValue(true);
    render(<AiSettings initial={AI_PREFS_DEFAULT} save={save} />);
    fireEvent.click(screen.getByLabelText(/Turn on AI features/));
    fireEvent.click(screen.getByLabelText(/Never send my content/));
    fireEvent.click(screen.getByRole("button", { name: "Save AI settings" }));
    await waitFor(() => expect(save).toHaveBeenCalledWith({ ai_features: true, never_send_content: true }));
    expect(await screen.findByText("Saved.")).toBeTruthy();
  });
});
