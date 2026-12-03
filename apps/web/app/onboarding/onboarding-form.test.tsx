import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { OnboardingOptions } from "@/lib/onboarding";

import { OnboardingForm } from "./onboarding-form";

afterEach(cleanup);

const VTU = "00000000-0000-0000-0000-000000000001";
const COLLEGE = "00000000-0000-0000-0000-000000000002";

const options: OnboardingOptions = {
  universities: [{ id: VTU, name: "Visvesvaraya Technological University", short_name: "VTU" }],
  colleges: [{ id: COLLEGE, university_id: VTU, name: "Demo Institute of Technology" }],
  programs: [{ id: "p1", university_id: VTU, code: "CSE", name: "Computer Science" }],
  subjects: [
    {
      id: "s1",
      university_id: VTU,
      code: "BCS501",
      name: "Software Engineering & Project Management",
      scheme_year: 2022,
      branch: "CSE",
      semester: 5,
    },
  ],
};

function choose(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

describe("OnboardingForm", () => {
  it("shows an error for every empty field and does not submit", () => {
    const action = vi.fn(async () => ({}));
    render(<OnboardingForm options={options} action={action} />);

    fireEvent.click(screen.getByRole("button", { name: "Save and continue" }));

    expect(screen.getByText("Choose your university")).toBeTruthy();
    expect(screen.getByText("Choose your college")).toBeTruthy();
    expect(screen.getByText("Choose your branch")).toBeTruthy();
    expect(screen.getByText("Choose your semester")).toBeTruthy();
    expect(action).not.toHaveBeenCalled();
  });

  it("keeps college and branch disabled until a university is chosen", () => {
    render(<OnboardingForm options={options} action={vi.fn(async () => ({}))} />);
    expect((screen.getByLabelText("College") as HTMLSelectElement).disabled).toBe(true);
    choose("University", VTU);
    expect((screen.getByLabelText("College") as HTMLSelectElement).disabled).toBe(false);
  });

  it("previews the semester's subjects and submits a complete form", async () => {
    const action = vi.fn(async () => ({}));
    render(<OnboardingForm options={options} action={action} />);

    choose("University", VTU);
    choose("College", COLLEGE);
    choose("Branch", "CSE");
    choose("Semester", "5");
    expect(screen.getByText("BCS501")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Save and continue" }));
    await waitFor(() => expect(action).toHaveBeenCalledTimes(1));
    const formData = (action.mock.calls[0] as unknown[])[1] as FormData;
    expect(Object.fromEntries(formData)).toEqual({
      accountType: "student",
      universityId: VTU,
      collegeId: COLLEGE,
      branch: "CSE",
      semester: "5",
    });
  });

  it("lets a teacher say so and explains that an admin checks it (change request #17)", async () => {
    const action = vi.fn(async () => ({}));
    render(<OnboardingForm options={options} action={action} />);
    fireEvent.click(screen.getByRole("radio", { name: "Teacher" }));
    expect(screen.getByText(/An admin checks teacher accounts/)).toBeTruthy();
    choose("University", VTU);
    choose("College", COLLEGE);
    choose("Branch", "CSE");
    choose("Semester", "5");
    fireEvent.click(screen.getByRole("button", { name: "Save and continue" }));
    await waitFor(() => expect(action).toHaveBeenCalledTimes(1));
    const formData = (action.mock.calls[0] as unknown[])[1] as FormData;
    expect(formData.get("accountType")).toBe("teacher");
  });

  it("shows a server error message", async () => {
    const action = vi.fn(async () => ({ message: "Those choices don't match. Please pick them again." }));
    render(
      <OnboardingForm
        options={options}
        action={action}
        initial={{ universityId: VTU, collegeId: COLLEGE, branch: "CSE", semester: "5" }}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Save and continue" }));
    expect(await screen.findByText("Those choices don't match. Please pick them again.")).toBeTruthy();
  });
});
