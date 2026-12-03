import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { NoteUpload } from "./note-upload";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/lib/supabase/client", () => ({ createClient: vi.fn() }));
afterEach(cleanup);

const TOPIC = "00000000-0000-0000-0000-0000000000aa";
const UNIT = "00000000-0000-0000-0000-0000000000bb";
const groups = [{ unitId: UNIT, unitNo: 5, title: "Estimation", topics: [{ id: TOPIC, name: "Empirical Estimation Models" }] }];

function fill(withCopyright: boolean) {
  fireEvent.change(screen.getByLabelText(/File/), { target: { files: [new File(["%PDF-1.4"], "n.pdf")] } });
  fireEvent.change(screen.getByLabelText("Title"), { target: { value: "COCOMO one-pager" } });
  if (withCopyright) fireEvent.click(screen.getByLabelText(/These are my own notes/));
  fireEvent.click(screen.getByRole("button", { name: "Share notes" }));
}

describe("NoteUpload", () => {
  it("requires the copyright confirmation", () => {
    const submit = vi.fn();
    render(<NoteUpload subjectId="s" groups={groups} initialTopicId={TOPIC} submit={submit} />);
    fill(false);
    expect(screen.getByText("Confirm these are your own notes or a question paper")).toBeTruthy();
    expect(submit).not.toHaveBeenCalled();
  });

  it("uploads with title, topic and share setting", async () => {
    const submit = vi.fn().mockResolvedValue(null);
    render(<NoteUpload subjectId="s" groups={groups} initialTopicId={TOPIC} submit={submit} />);
    fill(true);
    await waitFor(() => expect(submit).toHaveBeenCalled());
    expect(submit.mock.calls[0][1]).toEqual({ title: "COCOMO one-pager", unitId: UNIT, topicId: TOPIC, share: true });
    expect(await screen.findByText(/Your notes will appear/)).toBeTruthy();
  });

  it("uploads notes for a whole module without asking for a topic", async () => {
    const submit = vi.fn().mockResolvedValue(null);
    render(<NoteUpload subjectId="s" groups={groups} initialTopicId="" submit={submit} />);
    fireEvent.change(screen.getByLabelText("Module"), { target: { value: UNIT } });
    expect((screen.getByLabelText(/Topic/) as HTMLSelectElement).value).toBe("");
    expect(screen.getByRole("option", { name: "The whole module" })).toBeTruthy();
    fill(true);
    await waitFor(() => expect(submit).toHaveBeenCalled());
    expect(submit.mock.calls[0][1]).toEqual({ title: "COCOMO one-pager", unitId: UNIT, topicId: "", share: true });
  });

  it("uploads notes for the whole subject; there is no topic to pick", async () => {
    const submit = vi.fn().mockResolvedValue(null);
    render(<NoteUpload subjectId="s" groups={groups} initialTopicId="" submit={submit} />);
    fireEvent.change(screen.getByLabelText("Module"), { target: { value: "all" } });
    expect(screen.queryByLabelText(/Topic/)).toBeNull();
    fill(true);
    await waitFor(() => expect(submit).toHaveBeenCalled());
    expect(submit.mock.calls[0][1]).toEqual({ title: "COCOMO one-pager", unitId: "all", topicId: "", share: true });
  });

  it("asks what the notes cover when nothing is chosen", () => {
    const submit = vi.fn();
    render(<NoteUpload subjectId="s" groups={groups} initialTopicId="" submit={submit} />);
    fill(true);
    expect(screen.getByText("Choose the module these notes cover, or the whole subject")).toBeTruthy();
    expect(submit).not.toHaveBeenCalled();
  });

  it("explains a duplicate upload", async () => {
    render(<NoteUpload subjectId="s" groups={groups} initialTopicId={TOPIC} submit={vi.fn().mockResolvedValue("duplicate")} />);
    fill(true);
    expect(await screen.findByText(/already shared this exact file/)).toBeTruthy();
  });
});
