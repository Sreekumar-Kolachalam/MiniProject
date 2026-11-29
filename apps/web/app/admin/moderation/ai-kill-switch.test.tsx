import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { AiKillSwitch } from "./ai-kill-switch";

vi.mock("@/lib/supabase/client", () => ({ createClient: vi.fn() }));
afterEach(cleanup);

describe("AiKillSwitch", () => {
  it("switches AI off for everyone", async () => {
    const save = vi.fn().mockResolvedValue(true);
    render(<AiKillSwitch initial={true} save={save} />);
    fireEvent.click(screen.getByRole("button", { name: "Switch AI off" }));
    expect(await screen.findByText("Switched off for everyone.")).toBeTruthy();
    expect(save).toHaveBeenCalledWith(false);
  });

  it("keeps the old state when the change is refused", async () => {
    render(<AiKillSwitch initial={true} save={vi.fn().mockResolvedValue(false)} />);
    fireEvent.click(screen.getByRole("button", { name: "Switch AI off" }));
    expect((await screen.findByRole("alert")).textContent).toContain("admins only");
    expect(screen.getByText("On for students who opted in.")).toBeTruthy();
  });
});
