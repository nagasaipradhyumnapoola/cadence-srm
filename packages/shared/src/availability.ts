import {
  deriveClassesForDate,
  type BatchSlotTemplate,
  type CalendarDayRecord,
  type StudentEnrollmentInput,
} from "./calendar";

export type IntervalStatus = "free" | "busy" | "unknown";

export type BusyReason =
  | "class"
  | "lab"
  | "exam"
  | "meeting"
  | "personal"
  | "protected_study"
  | "unavailable_rule"
  | "buffer"
  | "unknown_academic_data";

export interface TimeInterval {
  startMs: number;
  endMs: number;
  status: IntervalStatus;
  reason?: BusyReason;
  label?: string;
}

export interface AvailabilityRuleInput {
  day_of_week: number; // 0=Sun .. 6=Sat
  start_time: string;  // HH:MM or HH:MM:SS
  end_time: string;
  rule_kind: "preferred" | "unavailable" | "protected_study" | "club";
  label?: string | null;
  is_active?: boolean;
}

export interface ExistingBusyBlock {
  starts_at: string;
  ends_at: string;
  reason: BusyReason;
  label?: string;
}

export interface SlotCandidate {
  starts_at: string; // ISO UTC
  ends_at: string;   // ISO UTC
  local_start: string; // HH:MM IST
  local_end: string;   // HH:MM IST
  status: IntervalStatus;
  reasons: BusyReason[];
  academic_state: "verified" | "no_classes" | "unknown";
}

export interface ComputeSlotsInput {
  dateIso: string; // YYYY-MM-DD in IST
  durationMinutes: number;
  bufferBeforeMin?: number;
  bufferAfterMin?: number;
  minNoticeMin?: number;
  stepMinutes?: number;
  nowMs?: number;
  batch?: number | null;
  enrollments?: StudentEnrollmentInput[];
  rules: AvailabilityRuleInput[];
  busyBlocks: ExistingBusyBlock[];
  requireAcademicVerification?: boolean;
  /** This one date differs from the weekly hours: "off", or open only between two times. */
  dayOverride?: "off" | { start_time: string; end_time: string } | null;
  calendarOverride?: CalendarDayRecord[];
  slotOverride?: BatchSlotTemplate[];
}

export const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

export function istDateTimeToMs(dateIso: string, hhmm: string): number {
  const [y, m, d] = dateIso.split("-").map(Number);
  const [hh, mm] = hhmm.slice(0, 5).split(":").map(Number);
  return Date.UTC(y, m - 1, d, hh, mm, 0, 0) - IST_OFFSET_MS;
}

export function msToIstHHMM(ms: number): string {
  const dt = new Date(ms + IST_OFFSET_MS);
  const hh = String(dt.getUTCHours()).padStart(2, "0");
  const mm = String(dt.getUTCMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}

export function istDayOfWeek(dateIso: string): number {
  const [y, m, d] = dateIso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function intervalsOverlap(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  return aStart < bEnd && bStart < aEnd;
}

export function mergeBusyIntervals(intervals: TimeInterval[]): TimeInterval[] {
  if (intervals.length <= 1) return [...intervals];
  const sorted = [...intervals].sort((a, b) => a.startMs - b.startMs);
  const merged: TimeInterval[] = [{ ...sorted[0] }];
  for (let i = 1; i < sorted.length; i++) {
    const curr = sorted[i];
    const last = merged[merged.length - 1];
    if (curr.startMs <= last.endMs && curr.status === last.status) {
      last.endMs = Math.max(last.endMs, curr.endMs);
    } else {
      merged.push({ ...curr });
    }
  }
  return merged;
}

/**
 * Deterministic academic-aware availability engine.
 * - Never assumes missing academic records mean a student is available.
 * - Distinguishes confirmed `free`, confirmed `busy`, and `unknown`.
 */
export function computeDailySlots(input: ComputeSlotsInput): {
  date: string;
  dayOrder: number | null;
  academicStatus: string;
  academicState: "verified" | "no_classes" | "unknown";
  slots: SlotCandidate[];
  busyTimeline: TimeInterval[];
} {
  const {
    dateIso,
    durationMinutes,
    bufferBeforeMin = 0,
    bufferAfterMin = 0,
    minNoticeMin = 0,
    stepMinutes = 30,
    nowMs = Date.now(),
    batch,
    enrollments = [],
    rules,
    busyBlocks,
    requireAcademicVerification = false,
    dayOverride = null,
    calendarOverride,
    slotOverride,
  } = input;

  const dow = istDayOfWeek(dateIso);
  const derived = deriveClassesForDate(dateIso, batch, enrollments, calendarOverride, slotOverride);

  const academicState: "verified" | "no_classes" | "unknown" = !derived.academicKnown
    ? "unknown"
    : derived.dayOrder === null
      ? "no_classes"
      : "verified";

  const activeRules = rules.filter((r) => r.is_active !== false && r.day_of_week === dow);
  const preferredWindows: Array<{ start_time: string; end_time: string }> =
    dayOverride && dayOverride !== "off" ? [dayOverride] : activeRules.filter((r) => r.rule_kind === "preferred");
  const blockingRules = activeRules.filter((r) => r.rule_kind !== "preferred");

  const busyTimeline: TimeInterval[] = [];

  for (const cls of derived.classes) {
    const isLab = /\b(L\d+|P\d+|LAB)\b/i.test(cls.course_title) || cls.period >= 11;
    busyTimeline.push({
      startMs: Date.parse(cls.starts_at),
      endMs: Date.parse(cls.ends_at),
      status: "busy",
      reason: isLab ? "lab" : "class",
      label: `${cls.course_code} · ${cls.course_title}`,
    });
  }

  for (const rule of blockingRules) {
    busyTimeline.push({
      startMs: istDateTimeToMs(dateIso, rule.start_time),
      endMs: istDateTimeToMs(dateIso, rule.end_time),
      status: "busy",
      reason: rule.rule_kind === "protected_study" ? "protected_study" : "unavailable_rule",
      label: rule.label ?? rule.rule_kind,
    });
  }

  for (const blk of busyBlocks) {
    busyTimeline.push({
      startMs: Date.parse(blk.starts_at),
      endMs: Date.parse(blk.ends_at),
      status: "busy",
      reason: blk.reason,
      label: blk.label,
    });
  }

  const effectiveWindows =
    dayOverride === "off"
      ? []
      : preferredWindows.length > 0
      ? preferredWindows.map((w) => ({
          startMs: istDateTimeToMs(dateIso, w.start_time),
          endMs: istDateTimeToMs(dateIso, w.end_time),
        }))
      : [
          {
            startMs: istDateTimeToMs(dateIso, "08:00"),
            endMs: istDateTimeToMs(dateIso, "21:00"),
          },
        ];

  const durationMs = durationMinutes * 60 * 1000;
  const beforeMs = bufferBeforeMin * 60 * 1000;
  const afterMs = bufferAfterMin * 60 * 1000;
  const stepMs = Math.max(10, stepMinutes) * 60 * 1000;
  const earliestAllowedMs = nowMs + minNoticeMin * 60 * 1000;

  const slots: SlotCandidate[] = [];
  const seen = new Set<number>();

  for (const win of effectiveWindows) {
    for (let t = win.startMs; t + durationMs <= win.endMs; t += stepMs) {
      if (seen.has(t)) continue;
      seen.add(t);
      const endMs = t + durationMs;
      if (t < earliestAllowedMs) continue;

      const reasons: BusyReason[] = [];
      for (const busy of busyTimeline) {
        if (intervalsOverlap(t - beforeMs, endMs + afterMs, busy.startMs, busy.endMs)) {
          reasons.push(busy.reason ?? "meeting");
        }
      }

      let status: IntervalStatus = "free";
      if (reasons.length > 0) {
        status = "busy";
      } else if (academicState === "unknown" && requireAcademicVerification) {
        // Explicit SRM teaching hours (08:00-18:10) stay UNKNOWN when timetable is missing
        const teachStart = istDateTimeToMs(dateIso, "08:00");
        const teachEnd = istDateTimeToMs(dateIso, "18:10");
        if (intervalsOverlap(t, endMs, teachStart, teachEnd)) {
          status = "unknown";
          reasons.push("unknown_academic_data");
        }
      }

      slots.push({
        starts_at: new Date(t).toISOString(),
        ends_at: new Date(endMs).toISOString(),
        local_start: msToIstHHMM(t),
        local_end: msToIstHHMM(endMs),
        status,
        reasons: Array.from(new Set(reasons)),
        academic_state: academicState,
      });
    }
  }

  slots.sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  return {
    date: dateIso,
    dayOrder: derived.dayOrder,
    academicStatus: derived.status,
    academicState,
    slots,
    busyTimeline: busyTimeline.sort((a, b) => a.startMs - b.startMs),
  };
}

/**
 * Intersect confirmed-free slots across multiple people for Group Scheduling.
 */
export function findMutualFreeSlots(perPersonSlots: SlotCandidate[][]): SlotCandidate[] {
  if (perPersonSlots.length === 0) return [];
  const base = perPersonSlots[0].filter((s) => s.status === "free");
  return base.filter((slot) => {
    const start = Date.parse(slot.starts_at);
    const end = Date.parse(slot.ends_at);
    return perPersonSlots.slice(1).every((personSlots) =>
      personSlots.some(
        (other) =>
          other.status === "free" &&
          Date.parse(other.starts_at) <= start &&
          Date.parse(other.ends_at) >= end
      )
    );
  });
}

/**
 * Deterministic check if an academic change (e.g., new exam or shifted day order)
 * conflicts with any scheduled meeting or personal commitment.
 */
export function detectScheduleConflicts(
  newAcademicBlocks: ExistingBusyBlock[],
  existingMeetings: Array<{ id: string; title: string; starts_at: string; ends_at: string }>
): Array<{ meetingId: string; meetingTitle: string; conflictLabel: string; conflictStartsAt: string }> {
  const conflicts: Array<{ meetingId: string; meetingTitle: string; conflictLabel: string; conflictStartsAt: string }> = [];
  for (const mtg of existingMeetings) {
    const mStart = Date.parse(mtg.starts_at);
    const mEnd = Date.parse(mtg.ends_at);
    for (const blk of newAcademicBlocks) {
      const bStart = Date.parse(blk.starts_at);
      const bEnd = Date.parse(blk.ends_at);
      if (intervalsOverlap(mStart, mEnd, bStart, bEnd)) {
        conflicts.push({
          meetingId: mtg.id,
          meetingTitle: mtg.title,
          conflictLabel: blk.label ?? blk.reason,
          conflictStartsAt: blk.starts_at,
        });
      }
    }
  }
  return conflicts;
}

/** How many classes a student can miss, or must attend, to stay at the minimum attendance. */
export function attendanceOutlook(
  present: number,
  conducted: number,
  minimum = 0.75
): { canMiss: number; mustAttend: number } {
  if (conducted <= 0) return { canMiss: 0, mustAttend: 0 };
  // The tiny offset keeps results like 3 / 0.75 = 3.9999… from rounding the wrong way.
  const canMiss = Math.floor(present / minimum - conducted + 1e-9);
  if (canMiss >= 0) return { canMiss, mustAttend: 0 };
  return { canMiss: 0, mustAttend: Math.ceil((minimum * conducted - present) / (1 - minimum) - 1e-9) };
}
