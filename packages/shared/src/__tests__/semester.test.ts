import { describe, expect, it } from "vitest";
import { currentAttendance, nextClassesStart, onePerCourse, semesterState, termOn } from "../calendar";

describe("which semester a student is in", () => {
  it("shows Academia's number on every day of the year", () => {
    for (const today of ["2026-07-25", "2026-10-01", "2026-12-27", "2027-01-07", "2027-04-01", "2027-06-01", "2028-02-01"])
      for (const semester of [1, 2, 3, 4, 5, 6, 7, 8]) expect(semesterState(semester, today)?.semester).toBe(semester);
  });
  it("adds the planner's dates for the semester Academia shows", () => {
    expect(semesterState(3, "2026-10-01")).toMatchObject({ phase: "studying" });
    expect(semesterState(3, "2026-12-27")).toMatchObject({ phase: "ended", ended_on: "2026-11-20", next_start: "2027-01-07" });
    expect(semesterState(4, "2026-12-27")).toMatchObject({ phase: "upcoming", starts_on: "2027-01-07" });
    expect(semesterState(4, "2027-02-01")).toMatchObject({ phase: "studying" });
    // Classes have started, but Academia has not moved the student yet.
    expect(semesterState(3, "2027-01-20")).toMatchObject({ phase: "ended", next_start: null });
  });
  it("uses the first year's own dates", () => {
    expect(semesterState(1, "2026-12-01")).toMatchObject({ phase: "studying" });
    expect(semesterState(1, "2026-12-10")).toMatchObject({ phase: "ended", ended_on: "2026-12-07" });
  });
  it("says unknown when the dates do not fit, and nothing without a semester", () => {
    expect(semesterState(5, "2028-02-01")).toMatchObject({ phase: "unknown" });
    expect(semesterState(4, "2026-10-01")).toMatchObject({ phase: "unknown" });
    expect(semesterState(null, "2026-12-27")).toBeNull();
  });
  it("finds the next start", () => {
    expect(nextClassesStart("2026-12-27")).toBe("2027-01-07");
    expect(nextClassesStart("2027-02-01")).toBeNull();
  });
  it("works out a term past the end of the planner", () => {
    expect(termOn("2026-12-27")).toBe("2026-27-odd");
    expect(termOn("2028-08-01")).toBe("2028-29-odd");
    expect(termOn("2029-02-01")).toBe("2028-29-even");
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
