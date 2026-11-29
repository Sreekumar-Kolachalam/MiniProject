import { afterEach, describe, expect, it, vi } from "vitest";

import { capture } from "./analytics";

afterEach(() => vi.unstubAllEnvs());

describe("capture", () => {
  it("does nothing without a PostHog key", async () => {
    vi.stubEnv("NEXT_PUBLIC_POSTHOG_KEY", "");
    const fetchImpl = vi.fn();
    await capture("signup", "u1", {}, fetchImpl);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("sends the event with only the user id and given properties", async () => {
    vi.stubEnv("NEXT_PUBLIC_POSTHOG_KEY", "phc_test");
    vi.stubEnv("NEXT_PUBLIC_POSTHOG_HOST", "https://ph.example/");
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(new Response("{}"));
    await capture("plan_created", "u1", { tasks: 55 }, fetchImpl);
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe("https://ph.example/capture/");
    expect(JSON.parse(String(init?.body))).toEqual({
      api_key: "phc_test", event: "plan_created", distinct_id: "u1", properties: { tasks: 55 },
    });
  });

  it("never throws when the network fails", async () => {
    vi.stubEnv("NEXT_PUBLIC_POSTHOG_KEY", "phc_test");
    await expect(capture("replan", "u1", {}, vi.fn().mockRejectedValue(new Error("offline")))).resolves.toBeUndefined();
  });
});
