import { describe, expect, it } from "vitest";
import { attendanceOutlook, parseQuickTask } from "../index";

// Friday 25 December 2026, 14:00 in India.
const now = new Date("2026-12-25T14:00:00+05:30");
const ist = (iso: string | null) => (iso ? new Date(Date.parse(iso) + 5.5 * 3600000).toISOString().slice(0, 16) : null);
const read = (s: string) => {
  const t = parseQuickTask(s, now);
  return [t.title, ist(t.dueAt)];
};

describe("parseQuickTask", () => {
  it.each([
    ["DBMS assignment tomorrow 5pm", "DBMS assignment", "2026-12-26T17:00"],
    ["Lab record today", "Lab record", "2026-12-25T23:59"],
    ["Revise unit 3 monday", "Revise unit 3", "2026-12-28T23:59"],
    ["Quiz friday", "Quiz", "2027-01-01T23:59"],
    ["Submit report 7 jan 10:30", "Submit report", "2027-01-07T10:30"],
    ["Fee due jan 7th", "Fee", "2027-01-07T23:59"],
    ["Call mentor at 5pm", "Call mentor", "2026-12-25T17:00"],
    ["Gym 6am", "Gym", "2026-12-26T06:00"],
    ["Project in 2 weeks", "Project", "2027-01-08T23:59"],
    ["Read chapter 12", "Read chapter 12", null],
    ["Buy sunscreen", "Buy sunscreen", null],
  ])("%s", (input, title, due) => expect(read(input)).toEqual([title, due]));

  it("reads the course and the important mark", () => {
    expect(parseQuickTask("CT2 prep #21csc205p !", now)).toMatchObject({ title: "CT2 prep", courseCode: "21CSC205P", important: true });
  });

  it("keeps text it cannot read as a date", () => {
    expect(read("Party 31 feb")).toEqual(["Party 31 feb", null]);
    expect(read("tomorrow")[0]).toBe("tomorrow");
  });
});

describe("attendanceOutlook", () => {
  it.each([
    [42, 50, 6, 0],
    [30, 40, 0, 0],
    [3, 4, 0, 0],
    [20, 40, 0, 40],
    [0, 0, 0, 0],
  ])("%i of %i", (present, total, canMiss, mustAttend) => expect(attendanceOutlook(present, total)).toEqual({ canMiss, mustAttend }));
});
