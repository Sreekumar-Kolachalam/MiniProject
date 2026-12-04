import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { UploadsFeed } from "./uploads-feed";

vi.mock("@/lib/supabase/client", () => ({ createClient: vi.fn() }));
afterEach(cleanup);

describe("UploadsFeed", () => {
  it("lists papers and notes with who shared them and when", () => {
    render(
      <UploadsFeed
        kind="all"
        uploads={[
          { kind: "note", id: "n1", createdAt: "2026-12-03T10:00:00Z", subject: "BCS501", subjectId: "s", title: "Module 1 notes", filePath: "s/n1.pdf", covers: "Module 1", uploader: "Asha", byTeacher: true },
          { kind: "paper", id: "p1", createdAt: "2026-12-01T10:00:00Z", subject: "BCS502", label: "2026 regular exam", questions: 20, uploader: null, byTeacher: false },
        ]}
      />,
    );
    expect(screen.getByText("Notes · BCS501 · Module 1 · by Asha · 3 Dec 2026, 3:30 pm")).toBeTruthy();
    expect(screen.getByText("By teacher")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Open" })).toBeTruthy();
    expect(screen.getByText("Question paper · 20 questions · by StudyPilot · 1 Dec 2026, 3:30 pm")).toBeTruthy();
    expect(screen.getByRole("link", { name: "View paper" }).getAttribute("href")).toBe("/papers/p1");
  });

  it("marks the chosen filter and says when nothing is shared", () => {
    render(<UploadsFeed kind="notes" uploads={[]} />);
    expect(screen.getByRole("link", { name: "Notes" }).getAttribute("aria-current")).toBe("page");
    expect(screen.getByRole("link", { name: "Question papers" }).getAttribute("href")).toBe("/uploads?kind=papers");
    expect(screen.getByText(/Nothing shared yet/)).toBeTruthy();
  });
});
