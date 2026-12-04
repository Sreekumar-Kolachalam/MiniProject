import { describe, expect, it } from "vitest";

import { answerPages, pageHref, pageRanges, pagesLabel, parsePages, statusLine, topicPages, answerPassage, keyWords, markKeyWords } from "./plan-notes";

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

describe("the answer from your notes", () => {
  it("keeps the words that say what a question is about", () => {
    expect(keyWords("Explain the layers of TCP/IP protocol suite with a neat diagram.")).toEqual(["layers", "tcp", "ip", "protocol", "suite"]);
  });

  it("returns a short page whole", () => {
    expect(answerPassage("  TCP/IP has four layers.\n", ["layers"])).toBe("TCP/IP has four layers.");
  });

  it("picks the part of a long page that matches the question", () => {
    const filler = Array.from({ length: 40 }, (_, i) => `Unrelated line ${i} about routers and cables.`);
    const page = [...filler.slice(0, 20), "TCP/IP model", "The TCP/IP protocol suite has four layers:", "Application, Transport, Internet, Link.", ...filler.slice(20)].join("\n");
    const passage = answerPassage(page, keyWords("Explain the layers of TCP/IP protocol suite"), 200);
    expect(passage.startsWith("TCP/IP model\nThe TCP/IP protocol suite has four layers:")).toBe(true);
    expect(passage.endsWith(" …")).toBe(true);
    expect(passage.length).toBeLessThan(300);
  });

  it("marks key words, endings aside", () => {
    const marked = markKeyWords("Protocols use a layer.", ["protocol", "layers"]);
    expect(marked.filter((p) => p.key).map((p) => p.text)).toEqual(["Protocols", "layer"]);
    expect(marked.map((p) => p.text).join("")).toBe("Protocols use a layer.");
  });
});
