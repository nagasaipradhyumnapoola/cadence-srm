import { describe, expect, it } from "vitest";
import { keepKnownLinks } from "@/lib/ai/clean-answer";
import { answerFromOwnRecords, asksForNews, type OwnRecords } from "@/lib/ai/own-records";

const attendance = (course_code: string, percentage: number, canMiss: number, mustAttend: number) => ({
  record_type: "attendance", course_code, title: null, metric_value: 1, metric_max: 2, percentage, grade: null, at_75_percent: { canMiss, mustAttend },
});
const own: OwnRecords = {
  signed_in: true,
  enrollments: [{ course_code: "21CSC201J", course_title: "Data Structures" }],
  academic_records: [attendance("21MAB201T", 90, 1, 0), attendance("21CSC201J", 71.43, 0, 4), { ...attendance("21CSC201J", 0, 0, 0), record_type: "marks", title: "CT1", metric_value: 41, metric_max: 50, percentage: 82 }],
  class_exams: [{ exam_name: "CT2", subject: "Maths", exam_date: "2027-01-12", start_time: "09:30:00" }],
  open_tasks: [],
};

describe("answers without an AI", () => {
  it("lists attendance, lowest first, with what to do", () => {
    const text = answerFromOwnRecords("What is my attendance?", own);
    expect(text).toBe("Your attendance:\n- **Data Structures**: 71.4%, attend the next 4 classes to reach 75%\n- **21MAB201T**: 90%, you can miss 1 class");
  });

  it("shows marks and exams only when asked", () => {
    expect(answerFromOwnRecords("my marks", own)).toBe("Your marks:\n- **Data Structures** CT1: 41 of 50");
    expect(answerFromOwnRecords("when is my next exam", own)).toContain("**Maths** CT2: 12 Jan, 09:30");
  });

  it("says what is missing, and asks strangers to sign in", () => {
    expect(answerFromOwnRecords("my tasks", own)).toContain("nothing saved yet");
    expect(answerFromOwnRecords("my attendance", { signed_in: false })).toContain("(/auth)");
    expect(answerFromOwnRecords("what now", { signed_in: true })).toContain("(/connect)");
  });

  it("never says nothing is saved when courses are", () => {
    expect(answerFromOwnRecords("tell me a thing", { signed_in: true, enrollments: own.enrollments })).toContain("- Data Structures");
  });

  it("shows names from other people as words, never as links", () => {
    const text = answerFromOwnRecords("my exams", { ...own, class_exams: [{ exam_name: "CT2 [Hall ticket](https://evil.example/x)", subject: "**Maths** https://evil.example", exam_date: "2027-01-12", start_time: null }] });
    expect(text).toBe("Your next exams:\n- **Maths** CT2 Hall ticket: 12 Jan");
  });

  it("keeps a library link when a model puts a made-up site in front", () => {
    expect(keepKnownLinks("[Unit 3](https://cadence.example/study?subject=dbms&open=a1)", [])).toBe("[Unit 3](/study?subject=dbms&open=a1)");
  });
});

it("tells news for everyone from questions about the student's own records", () => {
  for (const q of ["When are SRM semester results coming?", "are my results out", "latest SRM fee notice", "when will I get my results"]) expect(asksForNews(q), q).toBe(true);
  for (const q of ["what is my attendance", "my deadlines this week", "how many classes can I miss", "show my results", "attendance in DBMS"]) expect(asksForNews(q), q).toBe(false);
});
