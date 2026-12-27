import { describe, expect, it } from "vitest";
import { answerAboutMe, asksAboutMe, tidyQuestion } from "@/lib/ai/about-me";
import type { OwnRecords } from "@/lib/ai/own-records";

const today = "2026-12-27";
const row = (course_code: string, course_title: string, slot_label: string, room: string, faculty_name: string, credits = 4) => ({ course_code, course_title, slot_label, room, faculty_name, credits, term: "2026-27-odd", source_type: "academia_snapshot", verified_at: "2026-12-27T07:20:05Z" });
const own: OwnRecords = {
  signed_in: true,
  profile: { semester: 3, batch: 2, section: "K2", program: "B.Tech", department: "Computer Science" },
  enrollments: [
    row("21CSC201J", "Data Structures and Algorithms", "B", "TP 302", "Dr. A"),
    row("21CSC201J", "Data Structures and Algorithms", "P41-P42", "TP713", "Dr. A"),
    row("21CSC202J", "Operating Systems", "F", "TP 302", "Dr. B"),
  ],
  academic_records: [], class_exams: [], open_tasks: [],
};
const ask = (q: string, on = today, records = own) => {
  const about = asksAboutMe(q, on);
  return about && answerAboutMe(q, about, records, on);
};

describe("questions about the student", () => {
  it.each([
    "what sem am i stuying??", "what sem am i in", "which semester am i in", "wat sem iam in", "my current semester?", "which semster am I studying now", "what year am i in", "what is my sem",
  ])("semester: %s", (q) => {
    expect(ask(q)).toBe("Academia shows you in **semester 3** (checked Sunday, 27 December). Its last working day was Friday, 20 November. The next semester's classes start on Thursday, 7 January. This changes here as soon as Academia moves you to the next one.");
  });

  it.each([
    ["when does 4th sem start", "start"], ["when do classes start", "start"], ["till when are the holidays", "start"], ["when does college reopen?", "start"],
    ["what are my subjects", "courses"], ["my courses", "courses"], ["whats my subjets this sem", "courses"], ["what subjects do i have next sem", "courses"], ["4th sem subjects list", "courses"], ["4th sem subjects", "courses"], ["next sem courses?", "courses"],
    ["who is my dsa teacher", "faculty"], ["my facutly names", "faculty"], ["who teaches os", "faculty"], ["who is my OS sir", "faculty"],
    ["which room is my os class", "room"], ["how many credits do i have", "credits"], ["what is my batch", "group"], ["which section am i in", "group"],
    ["do i have class tomorrow", "classes"], ["my timetable for monday", "classes"], ["when is my next class", "classes"], ["any classes tmrw", "classes"],
    ["what is my attendence", "records"], ["show my marks", "records"], ["when is my next exam", "records"], ["can i bunk", "records"],
  ])("%s is about %s", (q, kind) => expect(asksAboutMe(q, today)?.kind).toBe(kind));

  it.each([
    "when are the semester results coming", "when will my results come", "os unit 3 notes", "show me my dsa ct2 paper", "how do i improve my attendance", "should i drop a course",
    "what is an operating system", "explain my marks", "when does the mess open", "what subjects are important for gate", "when does 5th sem start", "hackathons this month", "what is tomorrow's day order?", "syllabus of my courses", "who is the vice chancellor", "best elective for me next semester",
  ])("left to the assistant: %s", (q) => expect(asksAboutMe(q, today)).toBeNull());

  it("follows Academia, never the date", () => {
    const at = (semester: number) => ({ ...own, profile: { ...own.profile!, semester } });
    // Academia moved the student before classes began.
    expect(ask("what sem am i in", today, at(4))).toBe("Academia shows you in **semester 4** (checked Sunday, 27 December). Semester 4 classes start on Thursday, 7 January.");
    // Classes began, and Academia has not moved the student yet.
    expect(ask("what sem am i in", "2027-01-20", at(3))).toContain("**semester 3**");
    expect(ask("what sem am i in", "2027-01-20", at(3))).not.toContain("semester 4");
    // Set by hand, so it is not called Academia's.
    expect(ask("what sem am i in", today, { ...own, enrollments: [] })).toContain("Your profile says **semester 3**");
  });
  it("lists each course once", () => {
    expect(ask("what are my subjects")).toBe("Your 2 courses in semester 3:\n- **Data Structures and Algorithms** (21CSC201J)\n- **Operating Systems** (21CSC202J)");
  });
  it("does not guess courses SRM has not listed", () => {
    expect(ask("what are my subjects next sem")).toBe("Your next semester's courses are not in Cadence. It shows the courses Academia lists for you, and new ones come in by themselves once Academia has them. The next semester's classes start on Thursday, 7 January. The [Library](/study) has notes and papers by semester.");
  });
  it("picks the course that was named", () => {
    expect(ask("who is my dsa teacher")).toBe("Your faculty in semester 3:\n- **Data Structures and Algorithms**: Dr. A");
    expect(ask("which room is my os class")).toBe("Your rooms in semester 3:\n- **Operating Systems**: TP 302 (slot F)");
    expect(ask("how many credits do i have")).toContain("**8 credits**");
  });
  it("gives class times on a teaching day and the reason on a break", () => {
    expect(ask("do i have class tomorrow", "2026-10-01")).toMatch(/day order|No classes on/);
    expect(ask("do i have class tomorrow")).toContain("The next semester's classes start on Thursday, 7 January.");
  });
  it("does not send a connected student to connect again for attendance in the break", () => {
    expect(ask("what is my attendence")).toBe("Your attendance: nothing saved yet. SRM can close this page between semesters. It comes in by itself once it opens.");
  });
  it("is honest when nothing is saved or no one is signed in", () => {
    expect(ask("what are my subjects", today, { signed_in: true })).toContain("(/connect)");
    expect(ask("what sem am i in", today, { signed_in: false })).toContain("(/auth)");
    expect(ask("when do classes start", today, { signed_in: false })).toBe("B.Tech classes start on **Thursday, 7 January**, 11 days from now. This is from the SRM academic planner.");
  });
  it("reads typing mistakes without touching ordinary words", () => {
    expect(tidyQuestion("Wat sem am I stuying??")).toBe("what semester am i studying");
    expect(tidyQuestion("maths notes where")).toBe("maths notes where");
  });
});
