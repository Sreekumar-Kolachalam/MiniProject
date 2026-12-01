import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { LLM_DEFAULT } from "@/lib/ai-features";

import { AiModeSettings, type ModeActions } from "./ai-mode-settings";

vi.mock("@/lib/supabase/client", () => ({ createClient: vi.fn() }));
afterEach(cleanup);

const actions = (extra: Partial<ModeActions> = {}): ModeActions => ({
  save: vi.fn().mockResolvedValue({ provider: "groq", model: "llama-3.3-70b-versatile", key_hint: "1234" }),
  remove: vi.fn().mockResolvedValue(true),
  setMode: vi.fn().mockResolvedValue(true),
  ...extra,
});

describe("AiModeSettings (change request #11)", () => {
  it("starts on Standard (no AI) and shows no key form", () => {
    render(<AiModeSettings initial={LLM_DEFAULT} actions={actions()} />);
    expect((screen.getByLabelText(/Standard \(no AI\)/) as HTMLInputElement).checked).toBe(true);
    expect(screen.queryByLabelText("API key")).toBeNull();
  });

  it("tests and saves a key, then shows only its last 4 characters", async () => {
    const a = actions();
    render(<AiModeSettings initial={LLM_DEFAULT} actions={a} />);
    fireEvent.click(screen.getByLabelText(/AI with my own key/));
    fireEvent.change(screen.getByLabelText("Provider"), { target: { value: "groq" } });
    fireEvent.change(screen.getByLabelText("API key"), { target: { value: "gsk_secret_ABCD1234" } });
    fireEvent.click(screen.getByRole("button", { name: "Test & save key" }));
    await waitFor(() => expect(a.save).toHaveBeenCalledWith({ provider: "groq", model: "", api_key: "gsk_secret_ABCD1234" }));
    expect(await screen.findByText(/Key works and is saved/)).toBeTruthy();
    expect(screen.getByText("1234")).toBeTruthy();
    expect(document.body.textContent).not.toContain("gsk_secret");
    expect(screen.queryByLabelText("API key")).toBeNull();
  });

  it("shows the provider's reason when the key is rejected, and clears the field", async () => {
    const a = actions({ save: vi.fn().mockRejectedValue(new Error("The provider rejected this key. Check it was copied fully.")) });
    render(<AiModeSettings initial={LLM_DEFAULT} actions={a} />);
    fireEvent.click(screen.getByLabelText(/AI with my own key/));
    fireEvent.change(screen.getByLabelText("API key"), { target: { value: "sk-wrong-000000" } });
    fireEvent.click(screen.getByRole("button", { name: "Test & save key" }));
    expect((await screen.findByRole("alert")).textContent).toContain("rejected this key");
    expect((screen.getByLabelText("API key") as HTMLInputElement).value).toBe("");
  });

  it("switching back to standard keeps the saved key; removing deletes it", async () => {
    const a = actions();
    const saved = { mode: "own_key" as const, provider: "gemini", model: "gemini-2.5-flash", key_hint: "9876" };
    render(<AiModeSettings initial={saved} actions={a} />);
    expect(screen.getByText(/Google Gemini/)).toBeTruthy();
    fireEvent.click(screen.getByLabelText(/Standard \(no AI\)/));
    await waitFor(() => expect(a.setMode).toHaveBeenCalledWith("standard"));
    expect(await screen.findByText(/Your key stays saved/)).toBeTruthy();
    fireEvent.click(screen.getByLabelText(/AI with my own key/));
    fireEvent.click(await screen.findByRole("button", { name: "Remove key" }));
    await waitFor(() => expect(a.remove).toHaveBeenCalled());
    expect(await screen.findByText(/Key removed/)).toBeTruthy();
  });

  it("asks for the full key before sending anything", () => {
    const a = actions();
    render(<AiModeSettings initial={LLM_DEFAULT} actions={a} />);
    fireEvent.click(screen.getByLabelText(/AI with my own key/));
    fireEvent.click(screen.getByRole("button", { name: "Test & save key" }));
    expect(a.save).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toBe("Paste your full API key.");
  });

  it("built-in AI can be chosen without a key (#15)", async () => {
    const a = actions();
    render(<AiModeSettings initial={LLM_DEFAULT} actions={a} />);
    fireEvent.click(screen.getByLabelText(/StudyPilot AI \(built-in\)/));
    await waitFor(() => expect(a.setMode).toHaveBeenCalledWith("builtin"));
    expect(await screen.findByText("Using StudyPilot's built-in AI.")).toBeTruthy();
    expect(screen.queryByLabelText("API key")).toBeNull();
  });

  it("says when the built-in AI isn't switched on yet, and keeps a saved key when switching to it", async () => {
    const a = actions();
    const saved = { mode: "own_key" as const, provider: "groq", model: "llama-3.3-70b-versatile", key_hint: "4321" };
    render(<AiModeSettings initial={saved} builtinReady={false} actions={a} />);
    expect(screen.getByText(/Not switched on by your college yet/)).toBeTruthy();
    fireEvent.click(screen.getByLabelText(/StudyPilot AI \(built-in\)/));
    expect(await screen.findByText(/Your key stays saved/)).toBeTruthy();
  });
});
