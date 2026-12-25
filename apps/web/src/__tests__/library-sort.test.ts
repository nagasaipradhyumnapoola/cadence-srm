import { describe, expect, it } from "vitest";
import { findTest, findUnit, readableName, shortName, sortFile, tidyName, wordsOf } from "../../../../scripts/library_sort.mjs";

const place = (path: string, section = "pyqs") => sortFile({ path, section });

describe("sorting shared files", () => {
  it.each([
    ["Theory / Unit - 3 / Thrashing", 3],
    ["UNIT IV", 4],
    ["module v", 5],
    ["unit2_notes", 2],
    ["Theory / CT1 / UNIT 1 18CSC205J Operating Systems", 1],
    ["18CSE390T-U4-S7 SLO1&2 Content", 4],
    ["All units", null],
    ["Unit 4 230703bf67fa4b5fbcd83c1de1f3a3b7", 4],
  ])("finds the unit in %s", (path, unit) => {
    expect(place(path, "notes").unit).toBe(unit);
  });

  it("reads test numbers in every spelling", () => {
    for (const s of ["ct 2", "CT-2", "Ct2", "CLA T2", "CLAT-2", "cycle test 2", "CT II"]) expect(findTest(s), s).toBe(2);
    expect(findUnit("Batch 2")).toBeNull();
  });

  it.each([
    ["PYQ / CT Papers / CT-1 / oops ct1", "ct"],
    ["End Sem May 2025", "endsem"],
    ["PYQ Nov 2024", "endsem"],
    ["04. Question Bank / UNIT 1", "questions"],
    ["Lab / Experiment 3 / Outputs", "lab"],
    ["Syllabus / Syllabus", "syllabus"],
    ["Theory / CT1 / Unit 1 notes", "notes"],
    ["Assignments / Assignment 2", "assignments"],
  ])("puts %s on the %s shelf", (path, shelf) => {
    expect(place(path).shelf).toBe(shelf);
  });

  it("gives files names a student can read", () => {
    const words = wordsOf("Operating Systems", "OS", "os");
    const name = (path: string, section = "pyqs") => {
      const p = place(path, section);
      return shortName(readableName(path, p), p, words);
    };
    expect(name("OS Answer Key / SET A - CLA T1 - Answerkey")).toBe("CT1 Set A answer key");
    expect(name("End Sem May 2025 (21CSC202J)")).toBe("May 2025 (21CSC202J)");
    expect(name("Theory / Unit 2 / UNIT II OPERATING SYSTEMS", "notes")).toBe("Unit 2 notes");
    expect(name("Theory / Ct2 / 0hq8TaL7fQk29sLmZx81bPq0hq8TaL7f", "notes")).toBe("CT2 notes");
    expect(tidyName("DEADLOCK AVOIDANCE ALGORITHM(1).pdf")).toBe("Deadlock avoidance algorithm");
  });
});
