import { describe, expect, it } from "vitest";
import {
  computeDailySlots,
  detectScheduleConflicts,
  findMutualFreeSlots,
  istDateTimeToMs,
} from "../availability";
import { deriveClassesForDate, getCalendarDay, getVerifiedCalendarStats } from "../calendar";

describe("SRM verified calendar & day order resolver", () => {
  it("loads all 365 verified 2026-27 dates and 120 batch slots", () => {
    const stats = getVerifiedCalendarStats();
    expect(stats.totalDates).toBe(365);
    expect(stats.oddDates).toBe(184);
    expect(stats.evenDates).toBe(181);
    expect(stats.batchSlotTemplates).toBe(120);
    expect(stats.reconciliationDiffs).toBe(12);
  });

  it("resolves canonical official values on reconciled dates", () => {
    expect(getCalendarDay("2026-10-24")?.day_order).toBe(3);
    expect(getCalendarDay("2026-12-08")?.day_order).toBe(4);
    expect(getCalendarDay("2026-11-09")?.status).toBe("holiday");
    expect(getCalendarDay("2027-01-07")?.day_order).toBe(1);
    expect(getCalendarDay("2027-05-05")?.day_order).toBe(2);
  });

  it("never assumes missing enrollment means available", () => {
    const derived = deriveClassesForDate("2027-01-07", null, []);
    expect(derived.dayOrder).toBe(1);
    expect(derived.academicKnown).toBe(false);
  });

  it("derives classes accurately from batch 1 slot templates on Day Order 1", () => {
    const derived = deriveClassesForDate("2027-01-07", 1, [
      { course_code: "21CSC202J", course_title: "Operating Systems", slot_label: "A", room: "TP 501", term: "2026-27-even" },
      { course_code: "21CSC205P", course_title: "DBMS Lab", slot_label: "P6/P7", room: "UB 702", term: "2026-27-even" },
    ]);
    expect(derived.academicKnown).toBe(true);
    expect(derived.classes.length).toBe(4); // A (P1, P2) + P6 + P7
    expect(derived.classes[0].course_code).toBe("21CSC202J");
    expect(derived.classes[0].starts_at).toBe("2027-01-07T08:00:00+05:30");
  });
});

describe("Deterministic availability & conflict engine", () => {
  it("marks missing academic timetable slots during teaching hours as unknown when required", () => {
    const result = computeDailySlots({
      dateIso: "2027-01-07",
      durationMinutes: 60,
      stepMinutes: 60,
      nowMs: istDateTimeToMs("2027-01-06", "12:00"),
      batch: null,
      enrollments: [],
      rules: [{ day_of_week: 4, start_time: "09:00", end_time: "20:00", rule_kind: "preferred" }],
      busyBlocks: [],
      requireAcademicVerification: true,
    });
    expect(result.academicState).toBe("unknown");
    const morning = result.slots.find((s) => s.local_start === "10:00");
    const evening = result.slots.find((s) => s.local_start === "19:00");
    expect(morning?.status).toBe("unknown");
    expect(evening?.status).toBe("free");
  });

  it("blocks classes, buffers, and protected study sessions accurately", () => {
    const result = computeDailySlots({
      dateIso: "2027-01-07",
      durationMinutes: 50,
      bufferBeforeMin: 10,
      bufferAfterMin: 10,
      stepMinutes: 60,
      nowMs: istDateTimeToMs("2027-01-06", "12:00"),
      batch: 1,
      enrollments: [
        { course_code: "21CSC202J", course_title: "Operating Systems", slot_label: "A", term: "2026-27-even" },
      ],
      rules: [{ day_of_week: 4, start_time: "08:00", end_time: "19:00", rule_kind: "preferred" }],
      busyBlocks: [
        {
          starts_at: "2027-01-07T14:00:00+05:30",
          ends_at: "2027-01-07T15:00:00+05:30",
          reason: "protected_study",
          label: "DBMS Revision",
        },
      ],
    });
    expect(result.slots.find((s) => s.local_start === "08:00")?.status).toBe("busy");
    expect(result.slots.find((s) => s.local_start === "14:00")?.status).toBe("busy");
    expect(result.slots.find((s) => s.local_start === "11:00")?.status).toBe("free");
  });

  it("computes mutual free slots for group scheduling and detects academic changes", () => {
    const now = istDateTimeToMs("2027-01-06", "12:00");
    const a = computeDailySlots({
      dateIso: "2027-01-09", // Saturday (holiday/no classes)
      durationMinutes: 60,
      stepMinutes: 60,
      nowMs: now,
      rules: [{ day_of_week: 6, start_time: "10:00", end_time: "14:00", rule_kind: "preferred" }],
      busyBlocks: [{ starts_at: "2027-01-09T10:00:00+05:30", ends_at: "2027-01-09T11:00:00+05:30", reason: "meeting" }],
    });
    const b = computeDailySlots({
      dateIso: "2027-01-09",
      durationMinutes: 60,
      stepMinutes: 60,
      nowMs: now,
      rules: [{ day_of_week: 6, start_time: "10:00", end_time: "14:00", rule_kind: "preferred" }],
      busyBlocks: [{ starts_at: "2027-01-09T12:00:00+05:30", ends_at: "2027-01-09T13:00:00+05:30", reason: "personal" }],
    });
    const mutual = findMutualFreeSlots([a.slots, b.slots]);
    expect(mutual.map((m) => m.local_start)).toEqual(["11:00", "13:00"]);

    const conflicts = detectScheduleConflicts(
      [{ starts_at: "2027-01-10T10:00:00+05:30", ends_at: "2027-01-10T12:00:00+05:30", reason: "exam", label: "CT-1 OS" }],
      [{ id: "m1", title: "Club Sync", starts_at: "2027-01-10T11:00:00+05:30", ends_at: "2027-01-10T11:30:00+05:30" }]
    );
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0].meetingId).toBe("m1");
  });
});
