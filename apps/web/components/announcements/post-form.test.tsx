import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { PostForm } from "./post-form";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/lib/supabase/client", () => ({ createClient: vi.fn() }));
afterEach(cleanup);

const subjects = [{ id: "s1", code: "BCS501" }];

describe("PostForm", () => {
  it("reads the deadline, warns about duplicates and posts the edited deadline", async () => {
    const prepare = vi.fn().mockResolvedValue({
      deadline: "2026-12-12T23:59:00+05:30", matched: "12/12",
      duplicates: [{ id: "d1", title: "IA-2 BCS501 12/12", state: "confirmed", similarity: 92 }],
    });
    const post = vi.fn().mockResolvedValue(null);
    render(<PostForm collegeId="c1" subjects={subjects} prepare={prepare} post={post} />);
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "IA-2 on 12/12" } });
    fireEvent.change(screen.getByLabelText("Subject"), { target: { value: "s1" } });
    fireEvent.click(screen.getByRole("button", { name: /check the date/ }));

    expect(await screen.findByText(/This might already be posted/)).toBeTruthy();
    expect(screen.getByText(/We read “12\/12”/)).toBeTruthy();
    const input = screen.getByLabelText("Deadline (India time)") as HTMLInputElement;
    expect(input.value).toBe("2026-12-12T23:59");
    fireEvent.change(input, { target: { value: "2026-12-12T10:00" } });
    fireEvent.click(screen.getByRole("button", { name: "Post" }));
    await waitFor(() => expect(post).toHaveBeenCalled());
    expect(post.mock.calls[0][0]).toEqual({
      title: "IA-2 on 12/12", body: "", subject_id: "s1", source: "class", kind: "deadline", deadline: "2026-12-12T10:00:00+05:30",
    });
  });

  it("needs a title before checking", () => {
    const prepare = vi.fn();
    render(<PostForm collegeId="c1" subjects={subjects} prepare={prepare} post={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /check the date/ }));
    expect(screen.getByText("Write a short title")).toBeTruthy();
    expect(prepare).not.toHaveBeenCalled();
  });

  it("lets the student add a deadline when none was found", async () => {
    render(<PostForm collegeId="c1" subjects={subjects} prepare={vi.fn().mockResolvedValue({ deadline: null, matched: null, duplicates: [] })} post={vi.fn()} />);
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Bring ID cards" } });
    fireEvent.click(screen.getByRole("button", { name: /check the date/ }));
    expect(await screen.findByText(/We didn't find a date/)).toBeTruthy();
  });

  it("a deadline or test needs a date; a notice doesn't", async () => {
    const post = vi.fn().mockResolvedValue(null);
    render(<PostForm collegeId="c1" subjects={subjects} prepare={vi.fn().mockResolvedValue({ deadline: null, matched: null, duplicates: [] })} post={post} />);
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Lab records to the HOD" } });
    fireEvent.click(screen.getByRole("button", { name: /check the date/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Post" }));
    expect(await screen.findByText("Add the date for this deadline.")).toBeTruthy();
    expect(post).not.toHaveBeenCalled();

    fireEvent.click(screen.getByLabelText("General notice")); // switch the type and post again
    fireEvent.click(screen.getByRole("button", { name: "Post" }));
    await waitFor(() => expect(post).toHaveBeenCalledWith(expect.objectContaining({ kind: "notice", deadline: null })));
  });
});
