import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { TeacherRow, type TeacherRequest } from "./teacher-row";

afterEach(cleanup);

const request: TeacherRequest = {
  user_id: "11111111-1111-1111-1111-111111111111",
  name: "Prof. Rao",
  college: "Rao Bahadur Y Mahabaleswarappa Engineering College",
  created_at: "2026-12-03T10:00:00Z",
};

describe("TeacherRow (change request #17)", () => {
  it("approving says the person is now a teacher", async () => {
    const decide = vi.fn().mockResolvedValue({ ok: true });
    render(<ul><TeacherRow request={request} decide={decide} /></ul>);
    expect(screen.getByText("Prof. Rao")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Approve" }));
    await waitFor(() => expect(decide).toHaveBeenCalledWith(request.user_id, true));
    expect(await screen.findByText("Approved: they are now a teacher.")).toBeTruthy();
  });

  it("shows why a decision failed and keeps the buttons", async () => {
    const decide = vi.fn().mockResolvedValue({ ok: false, message: "Only admins can do this." });
    render(<ul><TeacherRow request={request} decide={decide} /></ul>);
    fireEvent.click(screen.getByRole("button", { name: "Decline" }));
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Approve" })).toBeTruthy();
  });
});
