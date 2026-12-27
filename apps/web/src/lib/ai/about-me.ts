import { coursesSemester, deriveClassesForDate, getCalendarDay, nextClassesStart, semesterState } from "@cadence/shared";
import { asksForNews, answerFromOwnRecords, plain, type OwnRecords } from "@/lib/ai/own-records";

/** Facts about the student that Cadence already holds, so no AI is needed to answer them. */
export type AboutMe =
  | { kind: "semester" | "faculty" | "room" | "credits" | "group" | "records" }
  | { kind: "start"; semester: number | null }
  | { kind: "courses"; semester: "next" | number | null }
  | { kind: "classes"; date: string | null };

const WORDS = [
  "semester", "studying", "subject", "subjects", "course", "courses", "attendance", "timetable", "schedule", "faculty", "teacher", "teachers",
  "teaches", "professor", "professors", "lecture", "classes", "tomorrow", "today", "section", "department", "credits", "marks", "exams", "current",
  "currently", "holidays", "vacation", "college", "assignment", "assignments", "start", "starting", "begin", "reopen", "monday", "tuesday", "wednesday",
  "thursday", "friday", "saturday", "which", "batch",
];
const KNOWN = new Set([...WORDS, "maths", "match", "where", "start", "state", "stats", "makes", "class", "going", "study", "witch", "glasses", "source", "sources", "coarse", "action", "teach", "grade"]);

/** How many letters differ, where two swapped letters count once. */
function distance(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 0; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}

/** Reads "what sem am i stuying??" as "what semester am i studying". Used to understand a question, never shown. */
export function tidyQuestion(question: string): string {
  return question
    .toLowerCase()
    .replace(/[’']/g, "")
    .replace(/[^a-z0-9%\s]+/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => {
      if (/^sems?$/.test(w)) return "semester";
      if (/^(tmrw|tmr|tmrow|tomoro|2moro)$/.test(w)) return "tomorrow";
      if (/^(wat|wht|whats|wats)$/.test(w)) return "what";
      if (/^(whos|whose)$/.test(w)) return "who";
      if (/^(iam|im|ive)$/.test(w)) return "i";
      if (/^(ma|mah|mines)$/.test(w)) return "my";
      if (/^(prof|profs|sir|sirs|mam|maam|madam|facultys|faculties|lecturers?|teaching)$/.test(w)) return "faculty";
      if (w.length < 5 || KNOWN.has(w) || /\d/.test(w)) return w;
      const near = WORDS.filter((k) => Math.abs(k.length - w.length) <= 2 && distance(w, k) <= (w.length < 7 ? 1 : 2));
      near.sort((a, b) => distance(w, a) - distance(w, b));
      return near[0] ?? w;
    })
    .join(" ");
}

const ME = /\b(i|my|mine|me|we|our)\b/;
const DAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

function askedSemester(q: string): "next" | number | null {
  const n = /\b([1-8])(?:st|nd|rd|th)?\s+semester\b|\bsemester\s+([1-8])\b/.exec(q);
  if (n) return Number(n[1] ?? n[2]);
  return /\b(next|upcoming|coming)\s+semester\b/.test(q) ? "next" : null;
}

/** Which of the student's own facts a question asks for. Null means it needs the assistant. */
export function asksAboutMe(question: string, todayIso: string): AboutMe | null {
  const q = tidyQuestion(question);
  if (q.split(" ").length > 16) return null;
  // Advice and what-if questions need thought, not a lookup.
  if (/\b(why|should|improve|if|better|best|explain|plan|tips?|compare|difference)\b|\bhow (do|to|can)\b/.test(q)) return null;
  const nth = askedSemester(q);

  if (!/\b(today|tomorrow|results?|exams?|mess|hostel|library|fees?)\b/.test(q) &&
    ((/\b(when|date|days?)\b/.test(q) && /\b(semester|classes|college|university)\b.*\b(start\w*|begins?|reopens?|opens?|resumes?)\b/.test(q)) ||
      /\b(when|till|until|how (many|long))\b.*\b(holidays?|vacation|break)\b/.test(q) || /\bholidays?\b.*\b(ends?|over|till|until)\b/.test(q)))
    return typeof nth === "number" && nth % 2 !== (Number(nextClassesStart(todayIso)?.slice(5, 7)) >= 6 ? 1 : 0) ? null : { kind: "start", semester: typeof nth === "number" ? nth : null };

  if (asksForNews(question) || /\b(notes?|papers?|pyqs?|syllabus|question|questions|slides|download|pdf|results?|elective|electives)\b/.test(q)) return null;

  const mine = ME.test(q);
  if (mine && /\b(attendance|attend|bunk|75|absent|marks?|scores?|grades?|cgpa|sgpa|internals?|exams?|tests?|tasks?|assignments?|deadlines?|due)\b/.test(q)) return { kind: "records" };

  if (/\bfaculty\b|\bteach(es|er|ers)?\b|\bprofessors?\b|\bwho\b.*\b(takes|handles)\b/.test(q) && /\b(who|name|names|list|my|which|show|tell)\b/.test(q) && !/\b(email|mail|phone|number|cabin|rating|review|reviews|contact)\b/.test(q))
    return { kind: "faculty" };
  if (/\bcredits?\b/.test(q) && mine) return { kind: "credits" };

  const weekday = DAYS.findIndex((d) => new RegExp(`\\b${d}\\b`).test(q));
  if (/\b(class|classes|timetable|schedule|lectures?|periods?)\b/.test(q) && !/\bmeetings?\b/.test(q) && (mine || /\b(do|have|any|next|is there)\b/.test(q))) {
    if (/\btoday\b|\bnow\b/.test(q)) return { kind: "classes", date: todayIso };
    if (/\btomorrow\b/.test(q)) return { kind: "classes", date: addDays(todayIso, 1) };
    if (weekday >= 0) return { kind: "classes", date: addDays(todayIso, (weekday - new Date(`${todayIso}T00:00:00Z`).getUTCDay() + 7) % 7 || 7) };
    if (/\bnext\b|\btimetable\b|\bschedule\b/.test(q)) return { kind: "classes", date: null };
  }
  if (/\b(room|where)\b/.test(q) && mine && /\b(room|class|classes|lectures?|lab|course|subject)\b/.test(q)) return { kind: "room" };

  if (/\b(subjects?|courses?)\b/.test(q) && (mine || nth) && (q.split(" ").length < 6 || /\b(what|which|list|show|tell|how many|my|give|are)\b/.test(q)) && !/\b(easy|easiest|hard|hardest|tough|important|pass|fail|drop)\b/.test(q))
    return { kind: "courses", semester: nth };
  if (mine && /\bsemester\b|\bwhat year\b|\bwhich year\b/.test(q) && /\b(what|which|current|currently|now|am|studying)\b/.test(q)) return { kind: "semester" };
  if (mine && /\b(batch|section|department|branch|program|degree)\b/.test(q) && /\b(what|which|tell|show|my)\b/.test(q)) return { kind: "group" };
  return null;
}

type Course = NonNullable<OwnRecords["enrollments"]>[number];

const day = (iso: string) => new Date(`${iso}T12:00:00+05:30`).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Kolkata" });
const clock = (iso: string) => new Date(iso).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });
const TINY = new Set(["and", "of", "the", "for", "to", "in", "a", "an"]);

/** One entry per course, though SRM lists its theory and lab on two rows. */
function merged(courses: Course[]) {
  const all = new Map<string, { code: string; title: string; faculty: string[]; places: string[]; credits: number }>();
  for (const c of courses) {
    const one = all.get(c.course_code) ?? { code: c.course_code, title: plain(c.course_title ?? c.course_code), faculty: [], places: [], credits: Number(c.credits ?? 0) };
    if (c.faculty_name && !one.faculty.includes(plain(c.faculty_name))) one.faculty.push(plain(c.faculty_name));
    if (c.room) one.places.push(`${plain(c.room)}${c.slot_label ? ` (slot ${plain(c.slot_label)})` : ""}`);
    all.set(c.course_code, one);
  }
  return [...all.values()];
}

/** The courses a question names by code, by short form such as "dsa", or by a long word in the title. */
function named<T extends { code: string; title: string }>(question: string, courses: T[]): T[] {
  const words = new Set(question.toLowerCase().replace(/[^a-z0-9\s]+/g, " ").split(/\s+/));
  return courses.filter((c) => {
    const title = c.title.toLowerCase().replace(/[^a-z\s]+/g, " ").split(/\s+/).filter((w) => w && !TINY.has(w));
    const short = title.map((w) => w[0]).join("");
    return words.has(c.code.toLowerCase()) || (short.length > 1 && words.has(short)) || title.some((w) => w.length > 5 && words.has(w));
  });
}

export function answerAboutMe(question: string, about: AboutMe, own: OwnRecords, todayIso: string): string {
  const saved = own.profile?.semester ?? null;
  const state = semesterState(saved, todayIso);

  if (about.kind === "start") {
    const semester = about.semester ?? state?.next?.semester ?? null;
    const year = Math.ceil((semester ?? saved ?? 3) / 2);
    const date = nextClassesStart(todayIso, year);
    if (!date) return "SRM has not put the next start date in its planner yet, as far as Cadence can see. Check [Academia](https://academia.srmist.edu.in).";
    const left = Math.round((Date.parse(date) - Date.parse(todayIso)) / 86400000);
    return `${semester ? `Semester ${semester} classes` : "B.Tech classes"} start on **${day(date)}**, ${left === 1 ? "tomorrow" : `${left} days from now`}. This is from the SRM academic planner.`;
  }

  if (!own.signed_in) return "[Sign in](/auth) first, then I can answer from your own courses, attendance and marks.";
  if (about.kind === "records") return answerFromOwnRecords(question, own, { onBreak: state?.phase === "break" });

  const connect = "That is not in Cadence yet. [Connect SRM](/connect) once and it fills in by itself.";
  const courses = merged(own.enrollments ?? []);
  const asked = named(question, courses);
  const list = asked.length ? asked : courses;
  const listed = coursesSemester(saved, own.enrollments ?? []);
  const label = listed ? `semester ${listed}` : "this semester";
  const over = Boolean(listed && state && (listed < state.semester || (listed === state.semester && state.phase === "break")));
  const later = state?.phase === "break" && state.next ? `Semester ${state.next.semester} classes start on ${day(state.next.starts_on)}.` : "";

  switch (about.kind) {
    case "semester": {
      if (!state) return connect;
      if (state.phase === "break" && state.next)
        return `You are on your semester break. You finished **semester ${state.semester}** (last working day ${day(state.ended_on!)}), and **semester ${state.next.semester}** starts on **${day(state.next.starts_on)}**.`;
      if (state.phase === "break") return `You finished **semester ${state.semester}** (last working day ${day(state.ended_on!)}). The dates for what comes next are not in the SRM planner yet.`;
      return `You are in **semester ${state.semester}**, year ${Math.ceil(state.semester / 2)}.${state.phase === "unknown" ? " That is the semester saved in your profile." : ""}`;
    }
    case "courses": {
      const wanted = about.semester === "next" ? (state?.next?.semester ?? null) : about.semester;
      if (about.semester === "next" && !wanted) return "I can't tell which semester comes next for you yet. [Connect SRM](/connect), or set your semester in [Settings](/settings).";
      if (wanted && wanted !== listed) {
        return `Your semester ${wanted} courses are not in Cadence. ${state && wanted >= state.semester ? "They come in by themselves once SRM puts them in your timetable." : "Cadence shows the ones SRM lists for you now."}${later && state?.next?.semester === wanted ? ` ${later}` : ""} The [Library](/study) has notes and papers by semester.`;
      }
      if (!courses.length) return connect;
      return `Your ${courses.length} courses in ${label}:\n${courses.map((c) => `- **${c.title}** (${c.code})`).join("\n")}${over ? `\n\nThat semester is over. ${later || "SRM has not listed your new courses yet."}` : ""}`;
    }
    case "faculty": {
      const lines = list.filter((c) => c.faculty.length).map((c) => `- **${c.title}**: ${c.faculty.join(", ")}`);
      return lines.length ? `Your faculty in ${label}:\n${lines.join("\n")}` : connect;
    }
    case "room": {
      const lines = list.filter((c) => c.places.length).map((c) => `- **${c.title}**: ${c.places.join(", ")}`);
      return lines.length ? `Your rooms in ${label}:\n${lines.join("\n")}` : connect;
    }
    case "credits": {
      const total = courses.reduce((sum, c) => sum + c.credits, 0);
      return total ? `Your ${label} courses add up to **${total} credits**:\n${courses.map((c) => `- ${c.title}: ${c.credits}`).join("\n")}` : connect;
    }
    case "group": {
      const p = own.profile;
      const lines = [["Program", p?.program], ["Department", p?.department], ["Section", p?.section], ["Batch", p?.batch]].filter(([, v]) => v).map(([k, v]) => `- ${k}: **${plain(String(v))}**`);
      return p?.batch || p?.section || p?.department ? lines.join("\n") : connect;
    }
    case "classes": {
      if (!courses.length) return connect;
      const batch = own.profile?.batch ?? null;
      if (!batch) return "Your batch is missing, so I can't work out class times. Choose it in [Settings](/settings).";
      const on = (date: string) => deriveClassesForDate(date, batch, own.enrollments!.map((c) => ({ ...c, course_title: c.course_title ?? c.course_code, slot_label: c.slot_label ?? "", room: c.room ?? null, term: c.term ?? "" })));
      let date = about.date;
      for (let i = 0; !date && i <= 14; i++) if (on(addDays(todayIso, i)).classes.length) date = addDays(todayIso, i);
      const found = date ? on(date) : null;
      if (found?.classes.length)
        return `${day(date!)}, day order ${found.dayOrder}:\n${found.classes.map((c) => `- ${clock(c.starts_at)} to ${clock(c.ends_at)}: **${plain(c.course_title)}**${c.room ? `, ${plain(c.room)}` : ""}`).join("\n")}`;
      const reason = date ? getCalendarDay(date)?.event_title : null;
      const none = date ? `No classes on ${day(date)}${reason ? ` (${plain(reason)})` : ""}.` : "You have no classes in the next two weeks.";
      return `${none}${later ? ` You are on your semester break. ${later} Your new timetable comes in once SRM adds it.` : ""}`;
    }
  }
}
