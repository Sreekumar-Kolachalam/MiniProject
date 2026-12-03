import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { OpenPages } from "./open-pages";

vi.mock("@/lib/supabase/client", () => ({ createClient: vi.fn() }));
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("OpenPages (#22)", () => {
  it("opens the PDF at the first page of the topic", async () => {
    const tab = { location: { href: "" }, close: vi.fn() };
    vi.spyOn(window, "open").mockReturnValue(tab as unknown as Window);
    const sign = vi.fn().mockResolvedValue("https://files/n.pdf?token=t");
    render(<OpenPages filePath="s/n.pdf" pages={[14, 12, 13]} sign={sign} />);
    fireEvent.click(screen.getByRole("button", { name: "Read pages 12–14" }));
    await waitFor(() => expect(tab.location.href).toBe("https://files/n.pdf?token=t#page=12"));
    expect(sign).toHaveBeenCalledWith("s/n.pdf");
  });

  it("says so when the file can't be opened", async () => {
    const tab = { location: { href: "" }, close: vi.fn() };
    vi.spyOn(window, "open").mockReturnValue(tab as unknown as Window);
    render(<OpenPages filePath="s/n.pdf" pages={[3]} prefix="Answer likely on" sign={vi.fn().mockResolvedValue(null)} />);
    fireEvent.click(screen.getByRole("button", { name: "Answer likely on page 3" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Couldn't open the PDF.");
    expect(tab.close).toHaveBeenCalled();
  });
});
