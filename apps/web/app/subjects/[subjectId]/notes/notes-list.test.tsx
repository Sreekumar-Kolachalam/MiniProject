import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { NoteCard } from "@/lib/notes";

import { NotesList } from "./notes-list";

vi.mock("@/lib/supabase/client", () => ({ createClient: vi.fn() }));
afterEach(cleanup);

const note = (extra: Partial<NoteCard> = {}): NoteCard => ({
  id: "n1", title: "COCOMO summary", file_path: "s/a.pdf", visibility: "shared", score: 2, my_vote: null,
  is_mine: false, contributor: "Asha", contributor_reputation: 12, created_at: "2026-11-29", ...extra,
});
const actions = () => ({ vote: vi.fn().mockResolvedValue(true), report: vi.fn().mockResolvedValue(true), open: vi.fn() });

describe("NotesList", () => {
  it("shows the contributor and their reputation", () => {
    render(<NotesList notes={[note()]} actions={actions()} />);
    expect(screen.getByText(/Asha · reputation 12/)).toBeTruthy();
  });

  it("upvotes, and clicking again removes the vote", async () => {
    const a = actions();
    render(<NotesList notes={[note()]} actions={a} />);
    fireEvent.click(screen.getByRole("button", { name: "Upvote COCOMO summary" }));
    expect(screen.getByLabelText("Score 3")).toBeTruthy();
    await waitFor(() => expect(a.vote).toHaveBeenCalledWith("n1", 1));
    fireEvent.click(screen.getByRole("button", { name: "Upvote COCOMO summary" }));
    await waitFor(() => expect(a.vote).toHaveBeenLastCalledWith("n1", null));
    expect(screen.getByLabelText("Score 2")).toBeTruthy();
  });

  it("rolls the score back if the vote fails", async () => {
    const a = { ...actions(), vote: vi.fn().mockResolvedValue(false) };
    render(<NotesList notes={[note()]} actions={a} />);
    fireEvent.click(screen.getByRole("button", { name: "Downvote COCOMO summary" }));
    expect(await screen.findByText("Couldn't save your vote.")).toBeTruthy();
    expect(screen.getByLabelText("Score 2")).toBeTruthy();
  });

  it("can't vote on or report your own note", () => {
    render(<NotesList notes={[note({ is_mine: true })]} actions={actions()} />);
    expect((screen.getByRole("button", { name: "Upvote COCOMO summary" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByText("Report")).toBeNull();
  });

  it("sends a report with the chosen reason", async () => {
    const a = actions();
    render(<NotesList notes={[note()]} actions={a} />);
    fireEvent.click(screen.getByText("Report"));
    fireEvent.click(screen.getByRole("button", { name: "Copyrighted material (textbook or paid notes)" }));
    await waitFor(() => expect(a.report).toHaveBeenCalledWith("n1", "Copyrighted material (textbook or paid notes)"));
    expect(await screen.findByText(/an admin will check it/)).toBeTruthy();
  });

  it("has an empty state", () => {
    render(<NotesList notes={[]} actions={actions()} />);
    expect(screen.getByText(/No notes for this topic yet/)).toBeTruthy();
  });

  it("a teacher's note says BY TEACHER and has no voting (change request #17)", () => {
    render(<NotesList notes={[note({ by_teacher: true, contributor: "Prof. Rao" })]} actions={actions()} />);
    expect(screen.getByText("By teacher")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Upvote COCOMO summary" })).toBeNull();
  });

  it("says when a note covers a whole module or the whole subject", () => {
    render(<NotesList notes={[note({ id: "m", title: "Mod", covers: "module" }), note({ id: "s", title: "All", covers: "subject" }), note({ id: "t", title: "Top", covers: "topic" })]} actions={actions()} />);
    expect(screen.getByText("Whole module")).toBeTruthy();
    expect(screen.getByText("Whole subject")).toBeTruthy();
    expect(screen.getAllByText(/^Whole /)).toHaveLength(2);
  });

  it("names the topic of a topic note when showing a whole module", () => {
    render(<NotesList notes={[note({ covers: "topic", topic_name: "Scrum" })]} actions={actions()} />);
    expect(screen.getByText("Topic: Scrum")).toBeTruthy();
  });

  it("opens a module PDF at the chosen topic's page", async () => {
    const opened = vi.spyOn(window, "open").mockReturnValue(null);
    const a = { ...actions(), open: vi.fn().mockResolvedValue("https://files/n.pdf?token=x") };
    render(<NotesList notes={[note({ covers: "module", topic_page: 12 })]} actions={a} />);
    expect(screen.getByText("Opens at page 12, where this topic starts")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "COCOMO summary" }));
    await waitFor(() => expect(opened).toHaveBeenCalledWith("https://files/n.pdf?token=x#page=12", "_blank", "noopener"));
    opened.mockRestore();
  });

  it("opens other notes at the start", async () => {
    const opened = vi.spyOn(window, "open").mockReturnValue(null);
    const a = { ...actions(), open: vi.fn().mockResolvedValue("https://files/n.pdf") };
    render(<NotesList notes={[note({ covers: "module", topic_page: null })]} actions={a} />);
    expect(screen.queryByText(/Opens at page/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "COCOMO summary" }));
    await waitFor(() => expect(opened).toHaveBeenCalledWith("https://files/n.pdf", "_blank", "noopener"));
    opened.mockRestore();
  });
});
