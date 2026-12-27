import type { attendanceOutlook } from "@cadence/shared";
import { needsLiveSearch } from "@/lib/ai/web-search";

/** What get_my_academic_snapshot returns for a signed-in student. */
export interface OwnRecords {
  signed_in: boolean;
  profile?: { semester: number | null; batch: number | null; section: string | null; program: string | null; department: string | null } | null;
  enrollments?: Array<{ course_code: string; course_title: string | null; slot_label?: string; room?: string | null; term?: string | null; faculty_name?: string | null; credits?: number | null; source_type?: string; verified_at?: string }>;
  academic_records?: Array<{
    record_type: string;
    course_code: string | null;
    title: string | null;
    metric_value: number | null;
    metric_max: number | null;
    percentage: number | null;
    grade: string | null;
    at_75_percent?: ReturnType<typeof attendanceOutlook>;
  }>;
  class_exams?: Array<{ exam_name: string; subject: string; exam_date: string; start_time: string | null }>;
  open_tasks?: Array<{ title: string; due_at: string | null }>;
}

/** News that is the same for everyone, such as when results are coming, so the student's own records have no part in it. */
export function asksForNews(question: string): boolean {
  if (!needsLiveSearch(question)) return false;
  const aboutResults = /\bwhen\b.*\bresults?\b|\bresults?\b.*\b(out|coming|come|released?|announced?|declared?|date)\b/i.test(question);
  return aboutResults || !/\b(my|mine|i|we|our)\b/i.test(question);
}

const WANTS = {
  attendance: /att?[ea]nd|bunk|75 ?%|\bmiss\b|\bskip\b|absent/i,
  marks: /\bmarks?\b|\bscores?\b|\bgrades?\b|\bcgpa\b|\bsgpa\b|internals?/i,
  exams: /\bexams?\b|\btests?\b|\bct ?-?\d?\b|\bfts?\b/i,
  tasks: /\btasks?\b|to.?do|assignments?|\bdue\b|deadlines?/i,
};

const day = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
const classes = (n: number) => `${n} class${n === 1 ? "" : "es"}`;

/** Names come from people, classmates included, so they are shown as plain words and can never be a link. */
export const plain = (text: string) => text.replace(/https?:\/\/\S*/gi, "").replace(/[[\]()*_`<>\\\s]+/g, " ").trim().slice(0, 120);

/** Answers from the student's own records alone, for when no AI that may read them is free. */
export function answerFromOwnRecords(question: string, own: OwnRecords, { onBreak = false } = {}): string {
  if (!own.signed_in) return "[Sign in](/auth) first, then I can look at your attendance, marks, exams and tasks.";
  const names = new Map((own.enrollments ?? []).map((e) => [e.course_code, e.course_title]));
  const records = own.academic_records ?? [];
  const called = (r: { course_code: string | null; title: string | null }) => plain((r.course_code && names.get(r.course_code)) || r.title || r.course_code || "") || "Course";

  const lists = {
    attendance: {
      title: "Your attendance",
      lines: records
        .filter((r) => r.record_type === "attendance" && (r.percentage !== null || r.metric_max))
        .map((r) => ({ r, pct: Number(r.percentage ?? (100 * Number(r.metric_value)) / Number(r.metric_max)) }))
        .sort((a, b) => a.pct - b.pct)
        .map(({ r, pct }) => {
          const { canMiss = 0, mustAttend = 0 } = r.at_75_percent ?? {};
          const advice = !r.at_75_percent ? "" : mustAttend ? `, attend the next ${classes(mustAttend)} to reach 75%` : canMiss ? `, you can miss ${classes(canMiss)}` : ", do not miss the next class";
          return `**${called(r)}**: ${Math.round(pct * 10) / 10}%${advice}`;
        }),
    },
    marks: {
      title: "Your marks",
      lines: records
        .filter((r) => r.record_type !== "attendance" && (r.metric_value !== null || r.grade))
        .map((r) => `**${called(r)}**${r.title && plain(r.title) !== called(r) ? ` ${plain(r.title)}` : ""}: ${r.grade ? plain(r.grade) : `${r.metric_value}${r.metric_max ? ` of ${r.metric_max}` : ""}`}`),
    },
    exams: {
      title: "Your next exams",
      lines: (own.class_exams ?? []).map((e) => `**${plain(e.subject)}** ${plain(e.exam_name)}: ${day(`${e.exam_date}T12:00:00+05:30`)}${e.start_time ? `, ${e.start_time.slice(0, 5)}` : ""}`),
    },
    tasks: { title: "Your open tasks", lines: (own.open_tasks ?? []).map((t) => `${plain(t.title)}${t.due_at ? `, due ${day(t.due_at)}` : ""}`) },
  };

  const asked = (Object.keys(WANTS) as Array<keyof typeof WANTS>).filter((k) => WANTS[k].test(question));
  const parts = (asked.length ? asked : (["attendance", "exams", "tasks"] as const)).map((k) => {
    const { title, lines } = lists[k];
    if (lines.length) return `${title}:\n${lines.slice(0, 12).map((l) => `- ${l}`).join("\n")}`;
    return asked.length ? `${title}: nothing saved yet. ${k === "tasks" ? "Add some in [Tasks](/tasks)." : k === "exams" ? "Exam dates appear once your class adds them." : onBreak ? "SRM can close this page between semesters. It comes in by itself once it opens." : "Bring them in from [Connect](/connect)."}` : "";
  });
  const found = parts.filter(Boolean).join("\n\n");
  if (found) return found;
  const mine = [...new Set((own.enrollments ?? []).map((e) => plain(e.course_title ?? e.course_code)))];
  if (mine.length) return `I can't answer that one right now. Try again in a minute. These are the courses you have saved:\n${mine.map((c) => `- ${c}`).join("\n")}`;
  return "Nothing is saved yet. Bring in your courses from [Connect](/connect) first.";
}
