import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ExampleAnswers, type ExampleAnswer } from "./example-answers";

vi.mock("@/lib/supabase/client", () => ({ createClient: vi.fn() }));
afterEach(cleanup);

const answer = (id: string, upvotes: number): ExampleAnswer => ({
  id, body: `Answer ${id} with enough words to be useful.`, upvotes, author: "Rep Ravi", my_vote: null, is_mine: false,
});

describe("ExampleAnswers", () => {
  it("lists answers by votes and only reps/faculty can add", () => {
    render(<ExampleAnswers questionId="q" initial={[answer("low", 1), answer("high", 5)]} canAdd={false} actions={{ vote: vi.fn(), add: vi.fn() }} />);
    const items = screen.getAllByRole("listitem");
    expect(items[0].textContent).toContain("Answer high");
    expect(screen.queryByLabelText(/Add an example answer/)).toBeNull();
  });

  it("a rep adds an answer (20+ characters)", async () => {
    const add = vi.fn().mockResolvedValue({ ...answer("new", 0), author: "You", is_mine: true });
    render(<ExampleAnswers questionId="q" initial={[]} canAdd actions={{ vote: vi.fn(), add }} />);
    fireEvent.change(screen.getByLabelText(/Add an example answer/), { target: { value: "too short" } });
    fireEvent.click(screen.getByRole("button", { name: "Add answer" }));
    expect(screen.getByText("Write at least 20 characters.")).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/Add an example answer/), { target: { value: "COCOMO II has three sub-models..." } });
    fireEvent.click(screen.getByRole("button", { name: "Add answer" }));
    await waitFor(() => expect(add).toHaveBeenCalledWith("COCOMO II has three sub-models..."));
    expect(await screen.findByText(/Answer new/)).toBeTruthy();
  });

  it("votes on an answer", async () => {
    const vote = vi.fn().mockResolvedValue(true);
    render(<ExampleAnswers questionId="q" initial={[answer("a", 2)]} canAdd={false} actions={{ vote, add: vi.fn() }} />);
    fireEvent.click(screen.getByRole("button", { name: "Upvote answer" }));
    expect(screen.getByLabelText("Score 3")).toBeTruthy();
    await waitFor(() => expect(vote).toHaveBeenCalledWith("a", 1));
  });
});
