import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { FeedbackButton } from "./feedback-button";

vi.mock("next/navigation", () => ({ usePathname: () => "/plan" }));
vi.mock("@/lib/supabase/client", () => ({ createClient: vi.fn() }));
afterEach(cleanup);

describe("FeedbackButton", () => {
  it("asks for text before sending", () => {
    const send = vi.fn();
    render(<FeedbackButton send={send} />);
    fireEvent.click(screen.getByRole("button", { name: "Feedback" }));
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(screen.getByText("Write a few words first.")).toBeTruthy();
    expect(send).not.toHaveBeenCalled();
  });

  it("sends the message with the current page", async () => {
    const send = vi.fn().mockResolvedValue(null);
    render(<FeedbackButton send={send} />);
    fireEvent.click(screen.getByRole("button", { name: "Feedback" }));
    fireEvent.change(screen.getByLabelText("What should we improve?"), { target: { value: "  More topics please " } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(await screen.findByText(/Thanks!/)).toBeTruthy();
    expect(send).toHaveBeenCalledWith("/plan", "More topics please");
  });
});
