import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { Subject } from "@/lib/onboarding";

import { SubjectsForm } from "./subjects-form";

afterEach(cleanup);

const s = (id: string, code: string, name: string, kind: "core" | "elective" = "core", group: string | null = null): Subject => ({
  id, university_id: "u", code, name, scheme_year: 2022, branch: "CSE", semester: 5, kind, elective_group: group,
});
const offered = [s("se", "BCS501", "Software Engineering"), s("cn", "BCS502", "Computer Networks"), s("unix", "BCS515C", "Unix System Programming", "elective", "PE-1")];

describe("SubjectsForm", () => {
  it("ticks the core subjects and asks for the elective", () => {
    render(<SubjectsForm offered={offered} selected={["se", "cn"]} action={vi.fn()} />);
    expect((screen.getByLabelText(/Software Engineering/) as HTMLInputElement).checked).toBe(true);
    expect((screen.getByLabelText(/Computer Networks/) as HTMLInputElement).checked).toBe(true);
    expect(screen.getByText("Professional elective 1")).toBeTruthy();
    expect((screen.getByLabelText(/Unix System Programming/) as HTMLInputElement).type).toBe("radio");
    expect((screen.getByLabelText(/Mine isn't listed yet/) as HTMLInputElement).checked).toBe(true);
  });

  it("shows the student's saved elective", () => {
    render(<SubjectsForm offered={offered} selected={["se", "unix"]} action={vi.fn()} />);
    expect((screen.getByLabelText(/Unix System Programming/) as HTMLInputElement).checked).toBe(true);
    expect((screen.getByLabelText(/Computer Networks/) as HTMLInputElement).checked).toBe(false);
  });
});
