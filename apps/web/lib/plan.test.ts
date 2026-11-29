import { describe, expect, it } from "vitest";

import { addDays, minutesLabel, missedTasks, nextDays, tasksOn, todayIST, weekOf, type PlanTask } from "./plan";

const task = (date: string, done = false): PlanTask => ({
  id: date, date, minutes: 30, kind: "study", reason: "", done, topic: "X", subject: "BCS501",
});

describe("plan helpers", () => {
  it("uses India time for today", () => {
    expect(todayIST(new Date("2027-01-04T20:00:00Z"))).toBe("2027-01-05"); // 01:30 IST next day
  });
  it("adds days across month ends", () => {
    expect(addDays("2027-01-31", 1)).toBe("2027-02-01");
  });
  it("gives Monday to Sunday of the week", () => {
    expect(weekOf("2027-01-06")).toEqual([
      "2027-01-04", "2027-01-05", "2027-01-06", "2027-01-07", "2027-01-08", "2027-01-09", "2027-01-10",
    ]);
    expect(weekOf("2027-01-10")[0]).toBe("2027-01-04");
  });
  it("lists the next 7 days from today", () => {
    expect(nextDays("2027-01-30")).toEqual([
      "2027-01-30", "2027-01-31", "2027-02-01", "2027-02-02", "2027-02-03", "2027-02-04", "2027-02-05",
    ]);
  });
  it("finds missed tasks: before today and not done", () => {
    const tasks = [task("2027-01-03"), task("2027-01-03", true), task("2027-01-04")];
    expect(missedTasks(tasks, "2027-01-04").map((t) => t.done)).toEqual([false]);
  });
  it("formats minutes", () => {
    expect([minutesLabel(45), minutesLabel(60), minutesLabel(135)]).toEqual(["45 min", "1 h", "2 h 15 min"]);
  });
});

describe("tasksOn", () => {
  it("returns a day's tasks in a stable order", () => {
    const day = "2027-01-04";
    const tasks: PlanTask[] = [
      { ...task(day), id: "1", topic: "Zeta", kind: "study" },
      { ...task(day), id: "2", topic: "Alpha", kind: "study" },
      { ...task(day), id: "3", topic: null, kind: "pyq" },
      { ...task(day), id: "4", topic: "Beta", kind: "revision" },
      { ...task("2027-01-05"), id: "5" },
    ];
    expect(tasksOn(tasks, day).map((t) => t.id)).toEqual(["4", "3", "2", "1"]);
  });
});
