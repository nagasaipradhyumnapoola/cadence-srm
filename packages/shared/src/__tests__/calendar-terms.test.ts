import { describe, expect, it } from "vitest";
import { currentTermCourses } from "../calendar";

const odd = { code: "A", term: "2026-27-odd" };
const even = { code: "B", term: "2026-27-even" };

describe("courses of the current term", () => {
  it("switches at the break and never mixes terms", () => {
    expect(currentTermCourses([odd, even], "2026-09-10")).toEqual([odd]);
    expect(currentTermCourses([odd, even], "2026-12-25")).toEqual([even]);
    expect(currentTermCourses([odd, even], "2027-02-10")).toEqual([even]);
  });
  it("keeps last term until the next one is imported", () => {
    expect(currentTermCourses([odd], "2027-01-10")).toEqual([odd]);
    expect(currentTermCourses([{ code: "C", term: "2025-26-even" }, odd], "2027-01-10")).toEqual([odd]);
  });
  it("keeps courses with no term", () => {
    expect(currentTermCourses([{ code: "X", term: null }], "2027-01-10")).toHaveLength(1);
    expect(currentTermCourses([], "2027-01-10")).toEqual([]);
  });
});
