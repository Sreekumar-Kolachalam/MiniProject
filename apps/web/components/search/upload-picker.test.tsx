import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { UploadPicker } from "./upload-picker";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, replace: vi.fn(), refresh: vi.fn() }) }));
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const subjects = [{ id: "s1", code: "BCS501" }, { id: "s2", code: "BCS502" }];

describe("UploadPicker (upload from Search)", () => {
  it("opens the notes share form for the chosen subject", () => {
    render(<UploadPicker subjects={subjects} />);
    fireEvent.change(screen.getByLabelText("Subject"), { target: { value: "s1" } });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(push).toHaveBeenCalledWith("/subjects/s1/notes?tab=share");
  });

  it("opens the question paper upload when that is chosen", () => {
    render(<UploadPicker subjects={subjects} />);
    fireEvent.click(screen.getByRole("radio", { name: /Question paper/ }));
    fireEvent.change(screen.getByLabelText("Subject"), { target: { value: "s2" } });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(push).toHaveBeenCalledWith("/subjects/s2/upload");
  });

  it("asks for a subject before going anywhere", () => {
    render(<UploadPicker subjects={subjects} />);
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(screen.getByRole("alert").textContent).toBe("Choose a subject first.");
    expect(push).not.toHaveBeenCalled();
  });
});
