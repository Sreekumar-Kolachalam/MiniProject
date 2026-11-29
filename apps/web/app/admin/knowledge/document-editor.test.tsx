import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { DocumentEditor, draftProblems, type KbDocument } from "./document-editor";

vi.mock("@/lib/supabase/client", () => ({ createClient: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
afterEach(cleanup);

const doc: KbDocument = {
  id: "d1", title: "Exam rules", source_url: "https://x.example/rules", last_updated: "2026-08-01",
  body: "Students need 85 percent attendance.", status: "indexed",
};

describe("draftProblems", () => {
  it("asks for a title, text, a real link and a date", () => {
    expect(draftProblems({ title: "x", source_url: "ftp://x", last_updated: "", body: "" })).toHaveLength(4);
    expect(draftProblems({ title: "Exam rules", source_url: "", last_updated: "2026-08-01", body: "Students need 85 percent attendance." })).toEqual([]);
  });
});

describe("DocumentEditor", () => {
  it("adds a new document for the admin's college", async () => {
    const save = vi.fn().mockResolvedValue(null);
    render(<DocumentEditor collegeId="c1" documents={[]} today="2026-11-29" save={save} />);
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Library" } });
    fireEvent.change(screen.getByLabelText("Text"), { target: { value: "The library is open from 8:30 AM to 8 PM." } });
    fireEvent.click(screen.getByRole("button", { name: "Add document" }));
    await waitFor(() => expect(save).toHaveBeenCalled());
    expect(save.mock.calls[0]).toEqual(["c1", { title: "Library", source_url: "", last_updated: "2026-11-29", body: "The library is open from 8:30 AM to 8 PM." }]);
    expect(await screen.findByText("Saved. It will be searchable in a minute.")).toBeTruthy();
  });

  it("edits an existing document and shows its indexing state", async () => {
    const save = vi.fn().mockResolvedValue(null);
    render(<DocumentEditor collegeId="c1" documents={[doc]} today="2026-11-29" save={save} />);
    expect(screen.getByText(/searchable/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(save.mock.calls[0][1].id).toBe("d1"));
  });

  it("does not save an incomplete document", () => {
    const save = vi.fn();
    render(<DocumentEditor collegeId="c1" documents={[]} today="2026-11-29" save={save} />);
    fireEvent.click(screen.getByRole("button", { name: "Add document" }));
    expect(save).not.toHaveBeenCalled();
    expect(screen.getByRole("status").textContent).toContain("Give the document a title.");
  });
});
