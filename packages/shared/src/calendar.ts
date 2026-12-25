import calendarData from "../data/srm_calendar_2026_27.json" with { type: "json" };

export interface CalendarDayRecord {
  date: string; // YYYY-MM-DD
  weekday: string;
  term: string;
  day_order: number | null;
  status: string;
  event_title: string | null;
}

export interface BatchSlotTemplate {
  batch: number;
  day_order: number;
  period: number;
  start_time: string; // HH:MM
  end_time: string;   // HH:MM
  slots: string[];
}

export interface StudentEnrollmentInput {
  course_code: string;
  course_title: string;
  slot_label: string;
  room?: string | null;
  course_type?: string | null;
  term: string;
}

export interface DerivedClassSession {
  date: string;
  day_order: number;
  period: number;
  course_code: string;
  course_title: string;
  room: string | null;
  starts_at: string; // ISO +05:30
  ends_at: string;   // ISO +05:30
  provenance: "slot_inferred" | "conflicting_slot_assignments";
}

const VERIFIED_CALENDAR = calendarData.calendar_days as CalendarDayRecord[];
const VERIFIED_SLOTS = calendarData.batch_slot_templates as BatchSlotTemplate[];

const CALENDAR_BY_DATE = new Map<string, CalendarDayRecord>(
  VERIFIED_CALENDAR.map((d) => [d.date, d])
);

export function getVerifiedCalendarStats() {
  const odd = VERIFIED_CALENDAR.filter((d) => d.term === "2026-27-odd");
  const even = VERIFIED_CALENDAR.filter((d) => d.term === "2026-27-even");
  const dayOrders = VERIFIED_CALENDAR.filter((d) => d.day_order !== null);
  const holidays = VERIFIED_CALENDAR.filter((d) => d.status === "holiday");
  return {
    totalDates: VERIFIED_CALENDAR.length,
    oddDates: odd.length,
    evenDates: even.length,
    dayOrderDates: dayOrders.length,
    holidayDates: holidays.length,
    batchSlotTemplates: VERIFIED_SLOTS.length,
    reconciliationDiffs: calendarData.reconciliation_diffs.length,
    verifiedAt: calendarData.verified_at,
  };
}

export function getCalendarDay(dateIso: string, overrideRows?: CalendarDayRecord[]): CalendarDayRecord | null {
  if (overrideRows) {
    const found = overrideRows.find((d) => d.date === dateIso);
    if (found) return found;
  }
  return CALENDAR_BY_DATE.get(dateIso) ?? null;
}

export function getNextClassDay(fromDateIso: string, overrideRows?: CalendarDayRecord[]): CalendarDayRecord | null {
  const rows = overrideRows ?? VERIFIED_CALENDAR;
  return (
    rows.find((d) => d.date > fromDateIso && d.status === "day_order_listed" && d.day_order !== null) ?? null
  );
}

/** "2026-27-odd" comes before "2026-27-even", which plain text order gets wrong. */
const termOrder = (term: string) => `${term.slice(0, 7)}${/even/i.test(term) ? 1 : 0}`;

/** Courses of the term being taught now or next. Without that term saved, the newest one there is. */
export function currentTermCourses<T extends { term?: string | null }>(courses: T[], todayIso: string): T[] {
  const teaching = getNextClassDay(todayIso)?.term ?? getCalendarDay(todayIso)?.term;
  const today = getCalendarDay(todayIso);
  const now = today?.day_order ? today.term : teaching;
  const terms = [...new Set(courses.map((c) => c.term).filter((t): t is string => Boolean(t)))];
  const pick = now && terms.includes(now) ? now : terms.sort((a, b) => termOrder(b).localeCompare(termOrder(a)))[0];
  return pick ? courses.filter((c) => !c.term || c.term === pick) : courses;
}

export function getUpcomingMilestones(fromDateIso: string, limit = 8, overrideRows?: CalendarDayRecord[]): CalendarDayRecord[] {
  const rows = overrideRows ?? VERIFIED_CALENDAR;
  return rows
    .filter((d) => d.date >= fromDateIso && (d.event_title || d.status === "holiday"))
    .slice(0, limit);
}

export function getSemesterStartDates(overrideRows?: CalendarDayRecord[]) {
  const rows = overrideRows ?? VERIFIED_CALENDAR;
  return rows.filter(
    (d) =>
      d.event_title &&
      /commencement of classes|enrolment day|last working day/i.test(d.event_title)
  );
}

export function parseSlotTokens(slotLabel: string): string[] {
  return Array.from(
    new Set(
      slotLabel
        .toUpperCase()
        .split(/[\s/+,-]+/)
        .map((t) => t.trim())
        .filter(Boolean)
    )
  );
}

export function deriveClassesForDate(
  dateIso: string,
  batch: number | null | undefined,
  enrollments: StudentEnrollmentInput[],
  calendarOverride?: CalendarDayRecord[],
  slotOverride?: BatchSlotTemplate[]
): {
  dayOrder: number | null;
  status: string;
  academicKnown: boolean;
  classes: DerivedClassSession[];
} {
  const day = getCalendarDay(dateIso, calendarOverride);
  if (!day) {
    return { dayOrder: null, status: "outside_verified_calendar", academicKnown: false, classes: [] };
  }
  if (day.status === "holiday" || day.status === "no_classes") {
    return { dayOrder: null, status: day.status, academicKnown: true, classes: [] };
  }
  if (day.status !== "day_order_listed" || !day.day_order) {
    return { dayOrder: null, status: day.status, academicKnown: true, classes: [] };
  }
  // Never assume missing batch/enrollments means student is free
  if (!batch || enrollments.length === 0) {
    return { dayOrder: day.day_order, status: "missing_enrollment_or_batch", academicKnown: false, classes: [] };
  }

  const slotsByToken = new Map<string, StudentEnrollmentInput[]>();
  for (const enr of enrollments) {
    if (enr.term && enr.term !== day.term) continue;
    for (const tok of parseSlotTokens(enr.slot_label)) {
      const list = slotsByToken.get(tok) ?? [];
      list.push(enr);
      slotsByToken.set(tok, list);
    }
  }

  const templates = (slotOverride ?? VERIFIED_SLOTS).filter(
    (t) => t.batch === batch && t.day_order === day.day_order
  );

  const classes: DerivedClassSession[] = [];
  for (const tpl of templates) {
    const matched = new Map<string, StudentEnrollmentInput>();
    for (const s of tpl.slots) {
      for (const enr of slotsByToken.get(s.toUpperCase()) ?? []) {
        matched.set(enr.course_code, enr);
      }
    }
    if (matched.size === 0) continue;
    const entries = Array.from(matched.values());
    const startTime = tpl.start_time.slice(0, 5);
    const endTime = tpl.end_time.slice(0, 5);
    classes.push({
      date: dateIso,
      day_order: day.day_order,
      period: tpl.period,
      course_code: entries.map((e) => e.course_code).join(" / "),
      course_title: entries.map((e) => e.course_title).join(" / "),
      room: entries[0]?.room ?? null,
      starts_at: `${dateIso}T${startTime}:00+05:30`,
      ends_at: `${dateIso}T${endTime}:00+05:30`,
      provenance: entries.length === 1 ? "slot_inferred" : "conflicting_slot_assignments",
    });
  }

  classes.sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  return {
    dayOrder: day.day_order,
    status: "day_order_listed",
    academicKnown: true,
    classes,
  };
}

export function getTodayIsoIST(now = new Date()): string {
  // Format UTC instant in Asia/Kolkata (+05:30)
  const istMs = now.getTime() + 5.5 * 60 * 60 * 1000;
  return new Date(istMs).toISOString().slice(0, 10);
}

export function getIstHour(now = new Date()): number {
  const istMs = now.getTime() + 5.5 * 60 * 60 * 1000;
  return new Date(istMs).getUTCHours();
}
