import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import type { Announcement } from "@/lib/announcements";

import { Deadlines } from "./deadlines";

afterEach(cleanup);

const a = (id: string, state: Announcement["state"]): Announcement => ({
  id, title: `Post ${id}`, body: null, deadline: "2099-12-12T18:29:00Z", source: "class", state,
  subject_code: "BCS501", is_mine: false, kind: "deadline", upvotes: 0, downvotes: 0, my_vote: null,
});

describe("Deadlines on the plan", () => {
  it("lists trusted deadlines and marks unconfirmed ones", () => {
    render(<Deadlines items={[a("1", "confirmed"), a("2", "unverified"), a("3", "official")]} />);
    expect(screen.getByText("confirmed")).toBeTruthy();
    expect(screen.getByText("official")).toBeTruthy();
    expect(screen.getByText("(unconfirmed)")).toBeTruthy();
  });

  it("renders nothing without upcoming deadlines", () => {
    const { container } = render(<Deadlines items={[]} />);
    expect(container.innerHTML).toBe("");
  });
});
