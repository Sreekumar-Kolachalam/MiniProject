import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { DeleteAccount } from "./delete-account";

const replace = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace }) }));
vi.mock("@/lib/supabase/client", () => ({ createClient: vi.fn() }));
afterEach(cleanup);

describe("DeleteAccount", () => {
  it("only enables the button after typing DELETE exactly", () => {
    render(<DeleteAccount remove={vi.fn()} />);
    const button = screen.getByRole("button", { name: "Delete my account" }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Type DELETE to confirm"), { target: { value: "delete" } });
    expect(button.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Type DELETE to confirm"), { target: { value: "DELETE" } });
    expect(button.disabled).toBe(false);
  });

  it("deletes, and shows an error if that fails", async () => {
    const remove = vi.fn().mockRejectedValue(new Error("500"));
    render(<DeleteAccount remove={remove} />);
    fireEvent.change(screen.getByLabelText("Type DELETE to confirm"), { target: { value: "DELETE" } });
    fireEvent.click(screen.getByRole("button", { name: "Delete my account" }));
    await waitFor(() => expect(remove).toHaveBeenCalledTimes(1));
    expect(await screen.findByText(/Couldn't delete your account/)).toBeTruthy();
  });
});

describe("DeleteAccount success", () => {
  it("goes to the login page after deleting", async () => {
    const remove = vi.fn().mockResolvedValue(undefined);
    render(<DeleteAccount remove={remove} />);
    fireEvent.change(screen.getByLabelText("Type DELETE to confirm"), { target: { value: "DELETE" } });
    fireEvent.click(screen.getByRole("button", { name: "Delete my account" }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/login?deleted=1"));
  });
});
