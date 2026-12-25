import { describe, expect, it } from "vitest";
import { parsePortalGrids, portalRecordKey } from "../portal-parser";

const TERM = "2026-27-odd";

const TIMETABLE_HEADER = [
  "S.No", "Course Code", "Course Title", "Credit", "Regn. Type", "Category",
  "Course Type", "Faculty Name", "Slot", "Room No.", "Academic Year",
];

describe("timetable", () => {
  it("reads courses, strips staff numbers, and uses the printed term", () => {
    const r = parsePortalGrids(
      [[
        TIMETABLE_HEADER,
        ["1", "26CSC101T", "Data  Structures", "4", "Regular", "Professional Core", "Theory", "Dr. Test Person (100123)", "A", "TP 401", "AY2026-27-EVEN"],
        ["2", "26CSC101L", "Data Structures Lab", "1", "Regular", "Professional Core", "Practical", "Dr. Test Person (100123)", "P10-P11-", "TP 402", "AY2026-27-EVEN"],
      ]],
      TERM
    );
    expect(r.sections).toEqual(["timetable"]);
    expect(r.enrollments).toHaveLength(2);
    expect(r.enrollments[0]).toMatchObject({
      term: "2026-27-even", course_code: "26CSC101T", course_title: "Data Structures",
      slot_label: "A", faculty_name: "Dr. Test Person", credits: 4, room: "TP 401",
    });
    expect(r.enrollments[1].slot_label).toBe("P10-P11");
  });

  it("splits Academia's one-long-row layout", () => {
    const one = ["1", "26MAB101T", "Calculus", "4", "Regular", "BS", "Theory", "A Teacher", "B", "UB 1", "AY2026-27-ODD"];
    const two = ["2", "26PYB101J", "Physics", "4", "Regular", "BS", "Theory", "B Teacher", "C", "UB 2", "AY2026-27-ODD"];
    const inHeaderRow = parsePortalGrids([[[...TIMETABLE_HEADER, ...one, ...two]]], TERM);
    const inNextRow = parsePortalGrids([[TIMETABLE_HEADER, [...one, ...two]]], TERM);
    expect(inHeaderRow.enrollments.map((e) => e.course_code)).toEqual(["26MAB101T", "26PYB101J"]);
    expect(inNextRow.enrollments).toEqual(inHeaderRow.enrollments);
  });

  it("survives a column it has never seen", () => {
    const r = parsePortalGrids(
      [[
        ["S.No", "Course Code", "New Column", "Course Title", "Slot", "Room No."],
        ["1", "26MAB101T", "??", "Calculus", "B", "UB 1"],
      ]],
      TERM
    );
    expect(r.enrollments[0]).toMatchObject({ course_code: "26MAB101T", course_title: "Calculus", slot_label: "B", room: "UB 1" });
  });

  it("reads academic profile fields but never identity fields", () => {
    const r = parsePortalGrids(
      [[
        ["Registration Number:", "RA0000000000000", "Name:", "SAMPLE STUDENT"],
        ["Combo / Batch:", "2/1", "Mobile:", "9000000000"],
        ["Program:", "B.Tech", "Department:", "Computer Science and Engineering-(D1 Section)"],
        ["Semester:", "3", "Class Room:", "TP 401"],
      ]],
      TERM
    );
    expect(r.profile).toEqual({
      batch: 1, program: "B.Tech", department: "Computer Science and Engineering", section: "D1", semester: 3,
    });
    expect(JSON.stringify(r)).not.toMatch(/RA0000|SAMPLE|9000000000/);
  });
});

describe("attendance", () => {
  const header = ["Course Code", "Course Title", "Category", "Faculty Name", "Slot", "Room No", "Hours Conducted", "Hours Absent", "Attn %"];

  it("is not mistaken for a timetable and keeps theory and lab apart", () => {
    const r = parsePortalGrids(
      [[
        header,
        ["26CSC101J Regular", "Data Structures", "Theory", "X", "A", "TP1", "40", "8", "80.00"],
        ["26CSC101J Regular", "Data Structures", "Practical", "X", "P1", "TP1", "20", "1", "95.00"],
      ]],
      TERM
    );
    expect(r.sections).toEqual(["attendance"]);
    expect(r.enrollments).toHaveLength(0);
    expect(r.records.map((x) => [x.metric_value, x.metric_max, x.percentage])).toEqual([[32, 40, 80], [19, 20, 95]]);
  });

  it("treats zero classes as no data and rejects impossible rows", () => {
    const r = parsePortalGrids(
      [[header, ["26CSC101J", "DS", "Theory", "X", "A", "TP1", "0", "0", "0"], ["26CSC102J", "OS", "Theory", "X", "B", "TP1", "5", "9", "0"]]],
      TERM
    );
    expect(r.records).toHaveLength(1);
    expect(r.records[0].percentage).toBeNull();
    expect(r.skipped).toBe(1);
  });
});

describe("marks", () => {
  it("reads each Academia test and borrows the title from attendance", () => {
    const r = parsePortalGrids(
      [
        [["Course Code", "Course Type", "Test Performance"], ["26CSC101J", "Theory", "FT-I/5.00 4.50 FT-II/15.00 Abs"]],
        [["Course Code", "Course Title", "Category", "Hours Conducted", "Hours Absent"], ["26CSC101J", "Data Structures", "Theory", "10", "1"]],
      ],
      TERM
    );
    const marks = r.records.filter((x) => x.record_type === "marks");
    expect(marks.map((m) => [m.title, m.metadata.assessment, m.metric_value, m.metric_max])).toEqual([
      ["Data Structures", "FT-I", 4.5, 5],
      ["Data Structures", "FT-II", null, 15],
    ]);
  });

  it("reads Student Portal totals and refuses scores above the maximum", () => {
    const r = parsePortalGrids(
      [[["Code", "Description", "Mark / Max. Mark"], ["26MAB101T", "Calculus", "42.5 / 50"], ["26MAB102T", "Algebra", "60 / 50"]]],
      TERM
    );
    expect(r.records).toHaveLength(1);
    expect(r.records[0]).toMatchObject({ metric_value: 42.5, metric_max: 50, percentage: 85 });
    expect(r.skipped).toBe(1);
  });

  it("keeps the same identity when a mark changes", () => {
    const at = (score: string) =>
      parsePortalGrids([[["Code", "Description", "Mark / Max. Mark"], ["26MAB101T", "Calculus", score]]], TERM).records[0];
    expect(portalRecordKey(at("40 / 50"))).toBe(portalRecordKey(at("45 / 50")));
  });
});

describe("exams and course status", () => {
  const header = ["Sem/Year/Trim", "Subject Code", "Subject Description", "Date & Session", "Hall No.", "Seat No."];

  it("converts sessions to 24h times, including noon crossings", () => {
    const r = parsePortalGrids(
      [[
        header,
        ["1", "26MAB101T", "Calculus", "12-NOV-2026 FN (10:00 - 1:00)", "TP 101", "12"],
        ["1", "26PYB101J", "Physics", "14-NOV-2026 AN (2:00 - 5:00)", "-", "-"],
        ["1", "26CYB101J", "Chemistry", "-", "-", "-"],
        ["1", "26EEE101J", "EEE", "31-FEB-2026 FN (10:00 - 1:00)", "-", "-"],
      ]],
      TERM
    );
    expect(r.records.map((x) => [x.exam_date, x.start_time, x.end_time, x.hall])).toEqual([
      ["2026-11-12", "10:00", "13:00", "TP 101"],
      ["2026-11-14", "14:00", "17:00", null],
      [null, null, null, null],
    ]);
    expect(r.skipped).toBe(1);
  });

  it("reads course status", () => {
    const r = parsePortalGrids(
      [[
        ["Course Category", "Code", "Description", "Credit", "Grade", "Completed Month & Year", "No. of Attempts"],
        ["BS", "26MAB101T", "Calculus", "4", "A+", "Nov - 2026", "1"],
      ]],
      TERM
    );
    expect(r.records[0]).toMatchObject({ grade: "A+", metric_value: 4, metadata: { completed_month: "2026-11", attempts: 1 } });
  });
});

it("returns nothing for unrelated tables", () => {
  const r = parsePortalGrids([[["Menu", "Home"], ["Links", "Help"]], []], TERM);
  expect(r).toEqual({ sections: [], profile: {}, enrollments: [], records: [], skipped: 0 });
});
