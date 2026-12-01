import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { AI_PREFS_DEFAULT } from "@/lib/ai-features";

import { AiSettings } from "./ai-settings";

vi.mock("@/lib/supabase/client", () => ({ createClient: vi.fn() }));
afterEach(cleanup);

describe("AiSettings", () => {
  it("starts off, and the old 'Turn on AI features' box is gone (it's the built-in AI choice now, #15)", () => {
    render(<AiSettings initial={AI_PREFS_DEFAULT} save={vi.fn()} />);
    expect(screen.queryByLabelText(/Turn on AI features/)).toBeNull();
    expect((screen.getByLabelText(/Never send my content/) as HTMLInputElement).checked).toBe(false);
  });

  it("saves the privacy choice and leaves the stored AI switch as it was", async () => {
    const save = vi.fn().mockResolvedValue(true);
    render(<AiSettings initial={{ ai_features: true, never_send_content: false }} save={save} />);
    fireEvent.click(screen.getByLabelText(/Never send my content/));
    fireEvent.click(screen.getByRole("button", { name: "Save AI settings" }));
    await waitFor(() => expect(save).toHaveBeenCalledWith({ ai_features: true, never_send_content: true }));
    expect(await screen.findByText("Saved.")).toBeTruthy();
  });
});
