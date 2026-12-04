import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { ClassList, type ClassStudent } from "./class-list";

afterEach(cleanup);

const summary = { sessions: 4, minutes: 200, topics: 2, fasterTopics: 1, trend: "improving" as const };
const asha: ClassStudent = { id: "a", name: "Asha", usn: "1RY22CS045", branch: "CSE", semester: 5, summary, lastAt: null };
const ravi: ClassStudent = { id: "b", name: "Ravi", usn: null, branch: "CSE", semester: 5, summary, lastAt: null };

describe("ClassList (#16, #21)", () => {
  it("shows each student's USN and links to their graphs", () => {
    render(<ClassList students={[asha, ravi]} query="" total={2} />);
    expect(screen.getByText("1RY22CS045 · CSE · Sem 5")).toBeTruthy();
    expect(screen.getByText("No USN given · CSE · Sem 5")).toBeTruthy();
    expect(screen.getByRole("link", { name: /Asha/ }).getAttribute("href")).toBe("/progress?student=a");
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("has a USN search that keeps what was typed and can be cleared", () => {
    render(<ClassList students={[asha]} query="CS045" total={2} />);
    const box = screen.getByRole("textbox", { name: "Find a student by USN" }) as HTMLInputElement;
    expect([box.name, box.value]).toEqual(["usn", "CS045"]);
    expect(screen.getByRole("status").textContent).toBe("1 of 2 students match “CS045”.");
    expect(screen.getByRole("link", { name: "Show everyone" }).getAttribute("href")).toBe("/teacher");
  });

  it("explains that only students who share their progress can be found", () => {
    render(<ClassList students={[]} query="1RY22CS999" total={2} />);
    expect(screen.getByRole("status").textContent).toMatch(/No student with USN “1RY22CS999” shares their progress with you\. Only students at your college who switch on “Share my progress” can be found\./);
  });
});
