import { describe, expect, it, vi } from "vitest";

import { difficultyLine, getProfile, minutesFor, paceLine, percent, sendCheckin } from "./learner";

vi.stubEnv("NEXT_PUBLIC_AI_SERVICE_URL", "http://ai.test");

describe("learner helpers (#13)", () => {
  it("turns 'less / longer' into minutes in 5-minute steps, within limits", () => {
    expect(minutesFor(60, 0.5)).toBe(30);
    expect(minutesFor(45, 1.5)).toBe(70);
    expect(minutesFor(15, 0.1)).toBe(5);
    expect(minutesFor(400, 2)).toBe(600);
  });

  it("explains pace and difficulty only when they matter", () => {
    expect(paceLine(1.05)).toBeNull();
    expect(paceLine(1.6)).toBe("You usually take 1.6× the planned time, so your plan gives you more.");
    expect(paceLine(0.6)).toContain("gives you less");
    expect(difficultyLine(undefined)).toBeNull();
    expect(difficultyLine(1.4)).toContain("need longer");
    expect(percent(0.456)).toBe("46%");
    expect(percent(null)).toBe("–");
  });

  it("sends a check-in and reads the profile with the student's token", async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ pace: 1.5, pace_note: null, replanned: true, message: "Saved." })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ pace: 1, pace_note: null, sessions: 0, topics: [], difficulty: {} })));
    await sendCheckin("tok", { task_id: "t", actual_minutes: 90, understanding: 2 }, fetchImpl);
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe("http://ai.test/learner/checkin");
    expect(JSON.parse(init.body)).toEqual({ task_id: "t", actual_minutes: 90, understanding: 2 });
    expect(new Headers(init.headers).get("Authorization")).toBe("Bearer tok");
    await getProfile("tok", "s 1", fetchImpl);
    expect(fetchImpl.mock.calls[1][0]).toBe("http://ai.test/learner/profile?subject_id=s%201");
  });
});
