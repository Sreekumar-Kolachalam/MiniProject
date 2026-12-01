import { describe, expect, it, vi } from "vitest";

import { blocks, explainQuestion } from "./tutor";

vi.stubEnv("NEXT_PUBLIC_AI_SERVICE_URL", "http://ai.test");

describe("tutor helpers (#14)", () => {
  it("splits a reply into headings, paragraphs and the check question", () => {
    const text = "## Exam answer\nCOCOMO is a model.\nIt has 3 levels.\n\n## Check\nCheck: what does it estimate?";
    expect(blocks(text)).toEqual([
      { kind: "heading", text: "Exam answer" },
      { kind: "text", text: "COCOMO is a model.\nIt has 3 levels." },
      { kind: "heading", text: "Check" },
      { kind: "check", text: "what does it estimate?" },
    ]);
    expect(blocks("**Check:** why?")).toEqual([{ kind: "check", text: "why?" }]);
  });

  it("asks the AI service to explain a question", async () => {
    const reply = { available: true, text: "x", reason: null, chat_id: "c", level_label: "Getting there", check: null };
    const fetchImpl = vi.fn().mockResolvedValue(new Response(JSON.stringify(reply)));
    expect(await explainQuestion("tok", "q1", fetchImpl)).toEqual(reply);
    expect(fetchImpl.mock.calls[0][0]).toBe("http://ai.test/tutor/explain");
    expect(JSON.parse(fetchImpl.mock.calls[0][1].body)).toEqual({ question_id: "q1" });
  });
});
