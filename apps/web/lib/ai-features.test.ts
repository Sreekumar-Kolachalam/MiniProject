import { describe, expect, it, vi } from "vitest";

import { askAi, sourceLabel } from "./ai-features";

describe("askAi", () => {
  it("posts the feature body with the student's token", async () => {
    vi.stubEnv("NEXT_PUBLIC_AI_SERVICE_URL", "http://ai.test/");
    const fetchImpl = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ available: false, text: null, reason: "AI is not set up on this server", cached: false, sources: [] })),
    );
    const answer = await askAi("tok", { kind: "topic", body: { topic_id: "t1" } }, fetchImpl);
    expect(answer.available).toBe(false);
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe("http://ai.test/ai/topic");
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body)).toEqual({ topic_id: "t1" });
    expect(new Headers(init.headers).get("Authorization")).toBe("Bearer tok");
  });
});

describe("sourceLabel", () => {
  it("numbers sources and says where they came from", () => {
    expect(sourceLabel({ kind: "note", title: "COCOMO cheat sheet", source: "Asha" }, 1)).toBe("[2] COCOMO cheat sheet (Asha)");
    expect(sourceLabel({ kind: "topic", title: null }, 0)).toBe("[1] Untitled (topic)");
  });
});
