import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AiServiceError, getMe, readNotePages } from "./ai";

const me = {
  id: "u1",
  email: "a@studypilot.test",
  name: "Student A",
  role: "student",
  branch: "CSE",
  semester: 5,
  reputation: 0,
  college: { id: "c1", name: "Demo Institute" },
};

function fakeFetch(status: number, body: unknown) {
  return vi.fn<typeof fetch>(async () => new Response(JSON.stringify(body), { status }));
}

beforeEach(() => vi.stubEnv("NEXT_PUBLIC_AI_SERVICE_URL", "http://ai.test/"));
afterEach(() => vi.unstubAllEnvs());

describe("getMe", () => {
  it("calls /me with the user's token and returns the parsed profile", async () => {
    const fetchImpl = fakeFetch(200, me);
    await expect(getMe("tok", fetchImpl)).resolves.toEqual(me);

    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe("http://ai.test/me");
    expect(new Headers(init?.headers).get("Authorization")).toBe("Bearer tok");
  });

  it("throws AiServiceError with the status on 401", async () => {
    const promise = getMe("bad", fakeFetch(401, { detail: "Invalid or expired token" }));
    await expect(promise).rejects.toBeInstanceOf(AiServiceError);
    await expect(promise).rejects.toMatchObject({ status: 401 });
  });

  it("rejects a response that doesn't match the schema", async () => {
    await expect(getMe("tok", fakeFetch(200, { id: "u1" }))).rejects.toThrow();
  });
});

describe("readNotePages (#22)", () => {
  it("asks the AI service to read a chosen note", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(new Response(JSON.stringify({ status: "reading" }), { status: 202 }));
    await expect(readNotePages("tok", "n1", fetchImpl)).resolves.toEqual({ status: "reading" });
    const [url, init] = fetchImpl.mock.calls[0];
    expect(String(url)).toMatch(/\/notes\/n1\/pages$/);
    expect(init.method).toBe("POST");
  });
});
