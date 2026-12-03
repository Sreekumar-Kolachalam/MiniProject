import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { FixPages } from "./fix-pages";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh, push: vi.fn(), replace: vi.fn() }) }));
vi.mock("@/lib/supabase/client", () => ({ createClient: vi.fn() }));
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("FixPages (#22)", () => {
  it("saves the student's own pages for the topic", async () => {
    const save = vi.fn().mockResolvedValue(true);
    render(<FixPages noteId="n" topicId="t" current={[3, 4]} pageCount={40} fixed={false} save={save} />);
    const input = screen.getByLabelText("Pages for this topic") as HTMLInputElement;
    expect(input.value).toBe("3-4");
    fireEvent.change(input, { target: { value: "12-14, 18" } });
    fireEvent.click(screen.getByRole("button", { name: "Save pages" }));
    await waitFor(() => expect(save).toHaveBeenCalledWith("n", "t", [12, 13, 14, 18]));
    expect(refresh).toHaveBeenCalled();
  });

  it("refuses pages the PDF doesn't have", () => {
    const save = vi.fn();
    render(<FixPages noteId="n" topicId="t" current={[]} pageCount={10} fixed={false} save={save} />);
    fireEvent.change(screen.getByLabelText("Pages for this topic"), { target: { value: "9-12" } });
    fireEvent.click(screen.getByRole("button", { name: "Save pages" }));
    expect(screen.getByRole("alert").textContent).toBe("This PDF has 10 pages.");
    expect(save).not.toHaveBeenCalled();
  });

  it("can go back to the automatic pages", async () => {
    const save = vi.fn().mockResolvedValue(true);
    render(<FixPages noteId="n" topicId="t" current={[5]} pageCount={10} fixed save={save} />);
    fireEvent.click(screen.getByRole("button", { name: "Use the automatic pages" }));
    await waitFor(() => expect(save).toHaveBeenCalledWith("n", "t", null));
  });
});
