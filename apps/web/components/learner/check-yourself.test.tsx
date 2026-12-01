import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { CheckYourself } from "./check-yourself";

vi.mock("@/lib/supabase/client", () => ({ createClient: vi.fn() }));
afterEach(cleanup);

const questions = [
  { id: "a", text: "Explain COCOMO.", marks: 10 },
  { id: "b", text: "What is effort?", marks: 4 },
];

describe("CheckYourself (#13)", () => {
  it("needs every question marked, then saves the score and shows the new level", async () => {
    const save = vi.fn().mockResolvedValue({ topic_id: "t", mastery: 0.5, level: "getting_there", level_label: "Getting there", understanding: null, check: [3, 4], sessions: 0 });
    render(<CheckYourself topicId="t" questions={questions} save={save} />);
    const button = screen.getByRole("button", { name: "Save my check" }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    fireEvent.click(screen.getAllByRole("radio", { name: "I could answer it" })[0]);
    fireEvent.click(screen.getAllByRole("radio", { name: "Partly" })[1]);
    fireEvent.click(button);
    await waitFor(() => expect(save).toHaveBeenCalledWith({ topic_id: "t", score: 3, out_of: 4 }));
    expect((await screen.findByRole("status")).textContent).toContain("getting there (50%)");
  });

  it("shows nothing when the topic has no past questions", () => {
    const { container } = render(<CheckYourself topicId="t" questions={[]} />);
    expect(container.innerHTML).toBe("");
  });
});
