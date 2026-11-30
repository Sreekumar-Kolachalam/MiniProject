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

describe("own AI key helpers (change request #11)", () => {
  it("lists the same providers as the server, with Claude included", async () => {
    const { LLM_PROVIDERS, providerLabel } = await import("./ai-features");
    expect(LLM_PROVIDERS.map((p) => p.id).sort()).toEqual(["anthropic", "deepseek", "gemini", "groq", "mistral", "openai", "openrouter"]);
    expect(providerLabel("anthropic")).toBe("Anthropic Claude");
  });

  it("sends the key to the AI service once and removes it with DELETE", async () => {
    const { saveLlmKey, deleteLlmKey } = await import("./ai-features");
    vi.stubEnv("NEXT_PUBLIC_AI_SERVICE_URL", "http://ai.test");
    const fetchImpl = vi.fn().mockResolvedValue(new Response(JSON.stringify({ provider: "openai", model: "gpt-4o-mini", key_hint: "abcd" })));
    expect((await saveLlmKey("tok", { provider: "openai", model: "", api_key: "sk-x" }, fetchImpl)).key_hint).toBe("abcd");
    expect(fetchImpl.mock.calls[0][0]).toBe("http://ai.test/llm/key");
    const del = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    expect(await deleteLlmKey("tok", del)).toBe(true);
    expect(del.mock.calls[0][1].method).toBe("DELETE");
  });
});
