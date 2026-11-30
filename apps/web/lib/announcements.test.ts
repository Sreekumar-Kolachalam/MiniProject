import { describe, expect, it } from "vitest";

import { applyVote, canVote, deadlineParts, formatDeadline, fromLocalInput, splitDeadlines, toLocalInput, type Announcement } from "./announcements";

const a = (extra: Partial<Announcement>): Announcement => ({
  id: "x", title: "IA-2", body: null, deadline: null, source: "class", kind: "deadline", state: "unverified",
  subject_code: "BCS501", is_mine: false, upvotes: 0, downvotes: 0, my_vote: null, ...extra,
});

describe("announcements", () => {
  it("lets other students vote on any post except official ones", () => {
    expect(canVote(a({}))).toBe(true);
    expect(canVote(a({ state: "confirmed" }))).toBe(true);
    expect(canVote(a({ is_mine: true }))).toBe(false);
    expect(canVote(a({ state: "official" }))).toBe(false);
  });

  it("applies the trust rule: 5 up -> confirmed, 3+ down and more down than up -> disputed", () => {
    expect(applyVote(a({ upvotes: 4 }), 1).state).toBe("confirmed");
    expect(applyVote(a({ upvotes: 5, my_vote: 1 }), 1).state).toBe("unverified"); // took the vote back
    expect(applyVote(a({ downvotes: 2 }), -1).state).toBe("disputed");
    expect(applyVote(a({ upvotes: 4, downvotes: 2 }), -1).state).toBe("unverified"); // 3 down but not more than up
    expect(applyVote(a({ state: "official" }), -1).state).toBe("official");
  });

  it("switching a vote moves it from one count to the other", () => {
    const v = applyVote(a({ upvotes: 3, my_vote: 1 }), -1);
    expect([v.upvotes, v.downvotes, v.my_vote]).toEqual([2, 1, -1]);
  });

  it("splits upcoming deadlines into trusted and unconfirmed, soonest first", () => {
    const now = new Date("2026-11-29T00:00:00Z");
    const { trusted, unconfirmed } = splitDeadlines(
      [
        a({ id: "late", state: "official", deadline: "2026-12-20T18:29:00Z" }),
        a({ id: "soon", state: "confirmed", deadline: "2026-12-01T18:29:00Z" }),
        a({ id: "rumour", deadline: "2026-12-05T18:29:00Z" }),
        a({ id: "fake", state: "disputed", deadline: "2026-12-03T18:29:00Z" }),
        a({ id: "past", state: "official", deadline: "2026-11-01T18:29:00Z" }),
        a({ id: "nodate", state: "official" }),
      ],
      now,
    );
    expect(trusted.map((x) => x.id)).toEqual(["soon", "late"]);
    expect(unconfirmed.map((x) => x.id)).toEqual(["rumour"]);
  });

  it("converts deadlines to and from the India-time input", () => {
    expect(toLocalInput("2026-12-12T18:29:00Z")).toBe("2026-12-12T23:59");
    expect(fromLocalInput("2026-12-12T23:59")).toBe("2026-12-12T23:59:00+05:30");
  });
});

describe("formatDeadline / deadlineParts (same text on server and browser)", () => {
  it("shows India time with fixed English names and lower-case am/pm", () => {
    expect(formatDeadline("2026-12-11T04:30:00Z")).toBe("Fri, 11 Dec, 10:00 am");
    expect(formatDeadline("2026-12-15T11:30:00Z")).toBe("Tue, 15 Dec, 5:00 pm");
  });

  it("handles midnight, noon and dates that change day in India", () => {
    expect(formatDeadline("2026-09-30T18:30:00Z")).toBe("Thu, 1 Oct, 12:00 am");
    expect(formatDeadline("2026-12-12T06:30:00Z")).toBe("Sat, 12 Dec, 12:00 pm");
  });

  it("gives the parts for the calendar block", () => {
    expect(deadlineParts("2026-12-11T04:30:00Z")).toEqual({ month: "Dec", day: "11", time: "10:00 am" });
  });
});
