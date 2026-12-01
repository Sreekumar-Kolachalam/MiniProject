import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { DeleteChat } from "./delete-chat";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/lib/supabase/client", () => ({ createClient: vi.fn() }));
afterEach(cleanup);

describe("DeleteChat", () => {
  it("asks first, then deletes and goes back to a new chat", async () => {
    const remove = vi.fn().mockResolvedValue(true);
    render(<DeleteChat chatId="c1" remove={remove} />);
    fireEvent.click(screen.getByRole("button", { name: /Delete chat/ }));
    expect(screen.getByText("Delete this chat for good?")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(remove).toHaveBeenCalledWith("c1"));
    expect(push).toHaveBeenCalledWith("/tutor");
  });
});
