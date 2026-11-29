import { describe, expect, it, vi } from "vitest";

import { askCollege, citationLabel } from "./assistant";

describe("askCollege", () => {
  it("posts the question with the student's token", async () => {
    vi.stubEnv("NEXT_PUBLIC_AI_SERVICE_URL", "http://ai.test");
    const fetchImpl = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ known: false, answer: "I don't know.", mode: "search", sources: [] })),
    );
    const answer = await askCollege("tok", "Wi-Fi password?", fetchImpl);
    expect(answer.known).toBe(false);
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe("http://ai.test/assistant/ask");
    expect(JSON.parse(init.body)).toEqual({ question: "Wi-Fi password?" });
  });
});

describe("citationLabel", () => {
  it("shows the title and the last-updated date", () => {
    expect(citationLabel({ kind: "document", title: "Exam rules", last_updated: "2026-08-01" })).toBe("Exam rules · updated 1 Aug 2026");
    expect(citationLabel({ kind: "announcement", title: "IA-2 moved", last_updated: "2026-10-02" })).toBe("IA-2 moved · announcement 2 Oct 2026");
  });
});
