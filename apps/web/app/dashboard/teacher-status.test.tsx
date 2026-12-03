import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { TeacherStatus } from "./teacher-status";

afterEach(cleanup);

describe("TeacherStatus (change request #17)", () => {
  it("a teacher sees their badge and a link to the class's progress", () => {
    render(<TeacherStatus role="faculty" request="approved" />);
    expect(screen.getByText("Teacher")).toBeTruthy();
    expect(screen.getByRole("link", { name: "See your class's progress" }).getAttribute("href")).toBe("/teacher");
  });

  it("a waiting request says an admin will check it", () => {
    render(<TeacherStatus role="student" request="pending" />);
    expect(screen.getByText(/an admin will check it soon/)).toBeTruthy();
  });

  it("a student without a request sees nothing", () => {
    const { container } = render(<TeacherStatus role="student" request={null} />);
    expect(container.textContent).toBe("");
  });
});
