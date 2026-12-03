import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { TutorChat } from "./tutor-chat";

const replace = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace, push: vi.fn(), refresh: vi.fn() }) }));
vi.mock("@/lib/supabase/client", () => ({ createClient: vi.fn() }));
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const subjects = [
  { id: "s1", code: "BCS501", name: "Software Engineering", topics: [{ id: "t1", name: "COCOMO", unit: 4 }] },
  { id: "s2", code: "BCS502", name: "Computer Networks", topics: [] },
];
const reply = (extra = {}) => ({ available: true, text: "COCOMO estimates effort.\nCheck: what does it estimate?", reason: null, chat_id: "c1", level_label: "Just starting", check: null, ...extra });

describe("TutorChat (#14)", () => {
  it("lists topics by VTU module, not unit", () => {
    render(<TutorChat chatId={null} subjects={subjects} aiOn send={vi.fn()} />);
    expect(screen.getByRole("option", { name: "Module 4 · COCOMO" })).toBeTruthy();
    expect(screen.queryByText(/Unit 4/)).toBeNull();
  });

  it("starts a chat for the chosen subject and topic, then moves to its page", async () => {
    const send = vi.fn().mockResolvedValue(reply());
    render(<TutorChat chatId={null} subjects={subjects} aiOn send={send} />);
    fireEvent.change(screen.getByLabelText(/Topic/), { target: { value: "t1" } });
    fireEvent.change(screen.getByLabelText("Your message"), { target: { value: "What is COCOMO?" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() => expect(send).toHaveBeenCalledWith({ subject_id: "s1", topic_id: "t1", text: "What is COCOMO?" }));
    expect(await screen.findByText("COCOMO estimates effort.")).toBeTruthy();
    expect(screen.getByText(/Check yourself:/)).toBeTruthy();
    expect(replace).toHaveBeenCalledWith("/tutor?chat=c1");
  });

  it("in a chat, shows the tutor's verdict on the student's answer", async () => {
    const send = vi.fn().mockResolvedValue(reply({ text: "Think of a builder's quote…", check: 0 }));
    render(<TutorChat chatId="c1" initial={[{ role: "tutor", content: "Check: what does it estimate?" }]} subjects={subjects} aiOn send={send} />);
    fireEvent.change(screen.getByLabelText("Your message"), { target: { value: "bugs" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() => expect(send).toHaveBeenCalledWith({ chat_id: "c1", text: "bugs" }));
    expect(await screen.findByText(/Not quite: here's another way/)).toBeTruthy();
    expect(screen.queryByLabelText("Subject")).toBeNull();
  });

  it("when the AI can't answer, keeps the message so it can be sent again", async () => {
    const send = vi.fn().mockResolvedValue(reply({ available: false, text: null, reason: "You have used today's 20 AI requests", chat_id: null }));
    render(<TutorChat chatId={null} subjects={subjects} aiOn send={send} />);
    fireEvent.click(screen.getByRole("button", { name: "Give me an easy example" }));
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getByText(/today's 20 AI requests/)).toBeTruthy();
    expect((screen.getByLabelText("Your message") as HTMLTextAreaElement).value).toBe("Give me an easy example");
  });

  it("without AI it explains how to turn it on and what works without it", () => {
    render(<TutorChat chatId={null} subjects={subjects} aiOn={false} />);
    expect(screen.getByText("The tutor needs an AI.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Settings" }).getAttribute("href")).toBe("/settings");
  });
});
