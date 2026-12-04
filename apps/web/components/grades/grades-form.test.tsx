import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { Entry } from "@/lib/grades";

import { GradesForm } from "./grades-form";

afterEach(cleanup);

const se: Entry = { key: "11111111-1111-1111-1111-111111111111", code: "BCS501", name: "SE", credits: 4, cieOnly: false, cie: null, see: null, target: null };
const mini: Entry = { key: "BCS586", code: "BCS586", name: "Mini Project", credits: 2, cieOnly: true, cie: null, see: null, target: null };

describe("GradesForm (change request #18)", () => {
  it("shows what's needed in the exam for the target grade", () => {
    render(<GradesForm semester={5} initial={[se]} initialPast={[]} save={vi.fn()} />);
    fireEvent.change(screen.getByLabelText("BCS501 internal marks out of 50"), { target: { value: "38" } });
    expect(screen.getByText("35/100")).toBeTruthy(); // a pass needs 35 on the paper
    fireEvent.change(screen.getByLabelText("BCS501 target grade"), { target: { value: "A" } });
    expect(screen.getByText("64/100")).toBeTruthy();
  });

  it("works out the grade and the SGPA once exam marks are in", () => {
    render(<GradesForm semester={5} initial={[se, mini]} initialPast={[]} save={vi.fn()} />);
    fireEvent.change(screen.getByLabelText("BCS501 internal marks out of 50"), { target: { value: "38" } });
    fireEvent.change(screen.getByLabelText("BCS501 exam marks out of 100"), { target: { value: "72" } });
    fireEvent.change(screen.getByLabelText("BCS586 internal marks out of 100"), { target: { value: "88" } });
    expect(screen.getByText(/\(8 points\) · total 74/)).toBeTruthy(); // grade A
    expect(screen.getAllByText("8.33")).toHaveLength(2); // SGPA (8 × 4 + 9 × 2) / 6, and CGPA with no earlier semesters
  });

  it("CIE below 20 says you can't sit the exam", () => {
    render(<GradesForm semester={5} initial={[se]} initialPast={[]} save={vi.fn()} />);
    fireEvent.change(screen.getByLabelText("BCS501 internal marks out of 50"), { target: { value: "15" } });
    expect(screen.getByText(/at least 20\/50 in CIE to sit the exam/)).toBeTruthy();
  });

  it("CGPA uses earlier semesters, and saving sends everything", async () => {
    const save = vi.fn().mockResolvedValue(true);
    render(<GradesForm semester={2} initial={[{ ...se, cie: 40, see: 80 }]} initialPast={[]} save={save} />);
    fireEvent.change(screen.getByLabelText("Semester 1 SGPA"), { target: { value: "8" } });
    fireEvent.change(screen.getByLabelText("Semester 1 credits"), { target: { value: "20" } });
    expect(screen.getByText("8.17")).toBeTruthy(); // (8 × 20 + 9 × 4) / 24
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(save).toHaveBeenCalledWith(2, [expect.objectContaining({ cie: 40, see: 80 })], [{ semester: 1, sgpa: 8, credits: 20 }]));
    expect(await screen.findByText("Saved. Only you can see your marks.")).toBeTruthy();
  });

  it("keeps an SGPA from sign-up that has no credits yet, and asks for them (#20)", async () => {
    const save = vi.fn().mockResolvedValue(true);
    render(<GradesForm semester={5} initial={[se]} initialPast={[{ semester: 4, sgpa: 7.85, credits: 0 }]} save={save} />);
    expect(screen.getByText("Add the credits for semester 4 to count it in your CGPA.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(save).toHaveBeenCalledWith(5, [se], [{ semester: 4, sgpa: 7.85, credits: 0 }]));
  });

  it("a target SGPA becomes a grade and exam mark per course", () => {
    render(<GradesForm semester={5} initial={[{ ...se, cie: 40 }]} initialPast={[]} save={vi.fn()} />);
    fireEvent.change(screen.getByLabelText("Target SGPA"), { target: { value: "9" } });
    expect(screen.getByText(/at least 80\/100 in the exam/)).toBeTruthy();
  });
});
