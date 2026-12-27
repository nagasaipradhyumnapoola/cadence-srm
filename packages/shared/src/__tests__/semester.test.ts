import { describe, expect, it } from "vitest";
import { coursesSemester, currentAttendance, nextClassesStart, onePerCourse, semesterState } from "../calendar";

describe("which semester a student is in", () => {
  it("knows a finished semester and the next one during the break", () => {
    expect(semesterState(3, "2026-12-27")).toEqual({ semester: 3, phase: "break", ended_on: "2026-11-20", next: { semester: 4, starts_on: "2027-01-07" } });
    // The same answer when the student already set the next one by hand.
    expect(semesterState(4, "2026-12-27")).toEqual(semesterState(3, "2026-12-27"));
  });
  it("moves on by itself when classes start", () => {
    expect(semesterState(3, "2026-10-01")).toMatchObject({ semester: 3, phase: "studying" });
    expect(semesterState(3, "2027-01-07")).toMatchObject({ semester: 4, phase: "studying" });
    expect(semesterState(4, "2027-05-20")).toMatchObject({ semester: 4, phase: "break", next: null });
  });
  it("uses the first year's own dates", () => {
    expect(semesterState(1, "2026-12-01")).toMatchObject({ semester: 1, phase: "studying" });
    expect(semesterState(1, "2026-12-10")).toMatchObject({ phase: "break", ended_on: "2026-12-07" });
  });
  it("says unknown outside the planner, and nothing without a semester", () => {
    expect(semesterState(5, "2028-02-01")).toMatchObject({ semester: 5, phase: "unknown", next: null });
    expect(semesterState(null, "2026-12-27")).toBeNull();
  });
  it("finds the next start", () => {
    expect(nextClassesStart("2026-12-27")).toBe("2027-01-07");
    expect(nextClassesStart("2027-02-01")).toBeNull();
  });
  it("labels courses by their own term", () => {
    expect(coursesSemester(3, [{ term: "2026-27-odd" }])).toBe(3);
    expect(coursesSemester(4, [{ term: "2026-27-odd" }])).toBe(3);
    expect(coursesSemester(3, [{ term: "2026-27-even" }])).toBe(4);
  });
  it("drops attendance from an older semester", () => {
    const rows = [{ course_code: "A" }, { course_code: "B" }];
    expect(currentAttendance(rows, [{ course_code: "B" }])).toEqual([{ course_code: "B" }]);
    expect(currentAttendance(rows, [])).toEqual(rows);
  });
  it("joins theory and lab so credits count once", () => {
    const base = { course_code: "21CSC201J", faculty_name: "Dr. A", credits: 4 };
    expect(onePerCourse([{ ...base, slot_label: "B", room: "TP 302" }, { ...base, slot_label: "P41-P42", room: "TP713" }, { ...base, course_code: "X", slot_label: "C", room: null }])).toEqual([
      { ...base, slot_label: "B and P41-P42", room: "TP 302 and TP713" },
      { ...base, course_code: "X", slot_label: "C", room: null },
    ]);
  });
});
