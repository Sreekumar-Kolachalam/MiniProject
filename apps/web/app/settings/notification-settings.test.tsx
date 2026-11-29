import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { NotificationSettings, type Prefs } from "./notification-settings";

vi.mock("@/lib/supabase/client", () => ({ createClient: vi.fn() }));
afterEach(cleanup);

const initial: Prefs = {
  email_enabled: true, telegram_enabled: true, plan_reminders: true, deadline_reminders: true,
  quiet_hours_start: null, quiet_hours_end: null, telegram_linked: false,
};

describe("NotificationSettings", () => {
  it("saves toggles and quiet hours (empty quiet hours become null)", async () => {
    const save = vi.fn().mockResolvedValue(true);
    render(<NotificationSettings initial={initial} actions={{ save, linkCode: vi.fn() }} />);
    fireEvent.click(screen.getByLabelText("Today's plan at 7 AM"));
    fireEvent.change(screen.getByLabelText("From"), { target: { value: "22:00" } });
    fireEvent.click(screen.getByRole("button", { name: "Save reminders" }));
    await waitFor(() => expect(save).toHaveBeenCalled());
    expect(save.mock.calls[0][0]).toEqual({
      email_enabled: true, telegram_enabled: true, plan_reminders: false, deadline_reminders: true,
      quiet_hours_start: "22:00", quiet_hours_end: null,
    });
    expect(await screen.findByText("Saved.")).toBeTruthy();
  });

  it("shows a one-time Telegram code to send to the bot", async () => {
    const linkCode = vi.fn().mockResolvedValue("AB12CD");
    render(<NotificationSettings initial={initial} actions={{ save: vi.fn(), linkCode }} />);
    fireEvent.click(screen.getByRole("button", { name: "Link Telegram" }));
    expect(await screen.findByText("/start AB12CD")).toBeTruthy();
  });

  it("shows when Telegram is already linked", () => {
    render(<NotificationSettings initial={{ ...initial, telegram_linked: true }} actions={{ save: vi.fn(), linkCode: vi.fn() }} />);
    expect(screen.getByText(/linked ✓/)).toBeTruthy();
  });
});
