import { describe, expect, it } from "vitest";

import {
  checkPoints,
  minutesPoints,
  pacePoints,
  summary,
  timeChange,
  topicSessions,
  trend,
  understandingPoints,
  type CheckinRow,
} from "./progress";

const row = (day: number, actual: number, extra: Partial<CheckinRow> = {}): CheckinRow => ({
  topic_id: "t1",
  topic: "Spiral model",
  subject: "BCS501",
  kind: "study",
  planned_minutes: 60,
  actual_minutes: actual,
  understanding: 3,
  created_at: `2026-12-${String(day).padStart(2, "0")}T10:00:00Z`,
  ...extra,
});

describe("progress (change request #16)", () => {
  it("the teacher's example: 60 minutes, then 30 minutes is 50% faster", () => {
    const sessions = [row(1, 60), row(3, 30, { kind: "revision" })];
    expect(timeChange(sessions)?.text).toBe("60 → 30 min, 50% faster");
    expect(minutesPoints(sessions).map((p) => [p.value, p.detail])).toEqual([
      [60, "Study: 60 min"],
      [30, "Revision 1: 30 min"],
    ]);
  });

  it("slower and about-the-same are said plainly; one session is not a change", () => {
    expect(timeChange([row(1, 40), row(2, 60)])?.text).toBe("40 → 60 min, 50% slower");
    expect(timeChange([row(1, 60), row(2, 57)])?.text).toBe("60 → 57 min, about the same");
    expect(timeChange([row(1, 60)])).toBeNull();
  });

  it("groups sessions by topic in date order, busiest topic first", () => {
    const rows = [
      row(5, 20, { topic_id: "t2", topic: "COCOMO" }),
      row(3, 30),
      row(1, 60),
      row(4, 25, { topic_id: null, topic: null }),
    ];
    const topics = topicSessions(rows);
    expect(topics.map((t) => [t.topic, t.sessions.map((s) => s.actual_minutes)])).toEqual([
      ["Spiral model", [60, 30]],
      ["COCOMO", [20]],
    ]);
  });

  it("pace is a weighted average of actual ÷ planned, like the plan uses", () => {
    const pts = pacePoints([row(1, 120), row(2, 60)]);
    expect(pts.map((p) => p.value)).toEqual([2, 1.7]); // 2, then 0.3 × 1 + 0.7 × 2
  });

  it("understanding and quick checks become chart points", () => {
    expect(understandingPoints([row(1, 60, { understanding: 2 }), row(2, 50, { understanding: null })]).map((p) => p.value)).toEqual([2]);
    expect(checkPoints([{ topic_id: "t1", topic: "X", score: 2, out_of: 3, created_at: "2026-12-01" }])[0].value).toBe(67);
  });

  it("trend: faster later sessions mean improving; slower or low understanding needs help", () => {
    expect(trend([row(1, 90), row(2, 80), row(3, 50), row(4, 45)])).toBe("improving");
    expect(trend([row(1, 50), row(2, 60), row(3, 90), row(4, 95)])).toBe("needs help");
    expect(trend([row(1, 60), row(2, 62)])).toBe("steady");
    expect(trend([row(1, 60, { understanding: 2 }), row(2, 61, { understanding: 1 })])).toBe("needs help");
    expect(trend([row(1, 60, { understanding: 2 }), row(2, 61, { understanding: 4 })])).toBe("improving");
    expect(trend([row(1, 60)])).toBe("not enough data");
  });

  it("summary counts sessions, minutes and topics that got faster", () => {
    expect(summary([row(1, 60), row(3, 30), row(2, 40, { topic_id: "t2" })])).toEqual({
      sessions: 3,
      minutes: 130,
      topics: 2,
      fasterTopics: 1,
      trend: "improving",
    });
  });
});
