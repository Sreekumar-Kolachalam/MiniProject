import { describe, expect, it } from "vitest";

import { coversLabel, mergeUploads, uploadDate, uploadKind, type NoteUpload, type PaperUpload } from "./uploads";

const paper = (id: string, createdAt: string): PaperUpload => ({ kind: "paper", id, createdAt, subject: "BCS501", label: "2026 regular exam", questions: 20, uploader: null, byTeacher: false });
const note = (id: string, createdAt: string): NoteUpload => ({ kind: "note", id, createdAt, subject: "BCS501", subjectId: "s", title: id, filePath: `s/${id}.pdf`, covers: "Module 1", uploader: "Asha", byTeacher: false });

describe("recent uploads", () => {
  it("puts papers and notes in one list, newest first", () => {
    const list = mergeUploads([paper("p1", "2026-12-01T10:00:00Z")], [note("n1", "2026-12-03T10:00:00Z"), note("n2", "2026-11-20T10:00:00Z")], "all");
    expect(list.map((u) => u.id)).toEqual(["n1", "p1", "n2"]);
  });

  it("filters by kind and keeps at most the limit", () => {
    const papers = [paper("p1", "2026-12-01T10:00:00Z")];
    const notes = [note("n1", "2026-12-03T10:00:00Z"), note("n2", "2026-12-02T10:00:00Z")];
    expect(mergeUploads(papers, notes, "notes").map((u) => u.id)).toEqual(["n1", "n2"]);
    expect(mergeUploads(papers, notes, "papers").map((u) => u.id)).toEqual(["p1"]);
    expect(mergeUploads(papers, notes, "all", 1).map((u) => u.id)).toEqual(["n1"]);
  });

  it("reads the filter safely and says what a note covers", () => {
    expect([uploadKind("notes"), uploadKind("papers"), uploadKind("x"), uploadKind(undefined)]).toEqual(["notes", "papers", "all", "all"]);
    expect([coversLabel("COCOMO", 1), coversLabel(null, 2), coversLabel(null, null)]).toEqual(["Topic: COCOMO", "Module 2", "Whole subject"]);
  });

  it("shows the date and time of upload in India time", () => {
    expect(uploadDate("2026-12-04T16:38:31Z")).toBe("4 Dec 2026, 10:08 pm");
    expect(uploadDate("2026-12-04T20:00:00Z")).toBe("5 Dec 2026, 1:30 am");
  });
});
