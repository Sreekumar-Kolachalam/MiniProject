import { describe, expect, it } from "vitest";

import { answerPages, pageHref, pageRanges, pagesLabel, parsePages, statusLine, topicPages } from "./plan-notes";

describe("plan notes (#22)", () => {
  it("shows pages as short ranges", () => {
    expect(pageRanges([15, 12, 13, 14, 18, 13])).toBe("12–15, 18");
    expect(pagesLabel([3])).toBe("page 3");
    expect(pagesLabel([3, 4])).toBe("pages 3–4");
  });

  it("reads what the student types, or says what's wrong", () => {
    expect(parsePages("12-15, 18", 40)).toEqual([12, 13, 14, 15, 18]);
    expect(parsePages(" 4 – 5 ", null)).toEqual([4, 5]);
    expect(parsePages("12-15", 13)).toBe("This PDF has 13 pages.");
    expect(parsePages("7-3", null)).toBe("“7-3” isn't a valid range.");
    expect(parsePages("abc", null)).toBe("“abc” isn't a page or a range like 12-15.");
    expect(parsePages("", null)).toBe("Type the page numbers, e.g. 12-15, 18.");
    expect(parsePages("1-61", null)).toBe("At most 60 pages per topic.");
  });

  it("groups pages by topic, and a student's fix wins", () => {
    const rows = [
      { page_no: 1, topic_id: "a" },
      { page_no: 2, topic_id: "a" },
      { page_no: 3, topic_id: null },
      { page_no: 4, topic_id: "b" },
    ];
    const pages = topicPages(rows, [{ topic_id: "b", pages: [9, 8] }]);
    expect(pages.get("a")).toEqual([1, 2]);
    expect(pages.get("b")).toEqual([8, 9]);
    expect(pages.has("c")).toBe(false);
  });

  it("opens a PDF at a page and groups answer pages per question", () => {
    expect(pageHref("https://x/f.pdf?token=t", 13)).toBe("https://x/f.pdf?token=t#page=13");
    expect(answerPages([{ question_id: "q", page_no: 7 }, { question_id: "q", page_no: 2 }]).get("q")).toEqual([7, 2]);
  });

  it("says where the PDF is in its reading", () => {
    const note = { noteId: "n", title: "t", filePath: "f.pdf", pageCount: 40 };
    expect(statusLine({ ...note, status: "done" })).toBe("Ready: 40 pages matched to your topics.");
    expect(statusLine({ ...note, status: "queued" })).toMatch(/Reading your PDF/);
    expect(statusLine({ ...note, status: "failed" })).toMatch(/couldn't read/);
  });
});
