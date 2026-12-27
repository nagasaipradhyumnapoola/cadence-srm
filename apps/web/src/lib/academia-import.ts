import { createHash } from "node:crypto";
import {
  detectScheduleConflicts,
  deriveClassesForDate,
  getTodayIsoIST,
  portalRecordKey,
  type PortalSection,
  termOn,
} from "@cadence/shared";
import { z } from "zod";
import type { createRequestSupabase } from "@/lib/supabase/server";

const text = (max: number) => z.string().trim().max(max);
const amount = z.number().finite().min(0).max(100000);

/** Shape accepted from the browser. Unknown keys are dropped. */
export const SnapshotSchema = z.object({
  content_hash: text(128).optional(),
  portal: text(60).optional(),
  account_alias: text(120).nullish(),
  complete_sections: z.array(z.enum(["timetable", "attendance", "marks", "exam", "course_status"])).max(5).optional(),
  profile: z
    .object({
      campus: text(60).nullish(),
      program: text(120).nullish(),
      department: text(160).nullish(),
      specialization: text(160).nullish(),
      semester: z.number().int().min(1).max(12).nullish(),
      section: text(12).nullish(),
      batch: z.number().int().min(1).max(2).nullish(),
      suggested_bio: text(500).nullish(),
    })
    .nullish(),
  batch: z.number().int().nullish(),
  semester: z.number().int().nullish(),
  section: text(12).nullish(),
  department: text(160).nullish(),
  enrollments: z
    .array(
      z.object({
        term: text(24),
        course_code: text(24).min(2),
        course_title: text(200).min(1),
        slot_label: text(60),
        room: text(60).nullish(),
        course_type: text(60).nullish(),
        credits: amount.nullish(),
        faculty_name: text(125).nullish(),
        source_type: text(40).optional(),
        verified_at: text(40).optional(),
      })
    )
    .max(80)
    .optional(),
  records: z
    .array(
      z.object({
        record_type: z.enum(["attendance", "marks", "exam", "course_status", "announcement"]),
        term: text(24).nullish(),
        course_code: text(24).nullish(),
        title: text(200).min(1),
        metric_value: amount.nullish(),
        metric_max: amount.nullish(),
        percentage: z.number().min(0).max(100).nullish(),
        grade: text(16).nullish(),
        exam_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullish(),
        start_time: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/).nullish(),
        end_time: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/).nullish(),
        hall: text(60).nullish(),
        metadata: z.record(z.unknown()).optional(),
        content_hash: text(128).nullish(),
        verified_at: text(40).optional(),
      })
    )
    .max(500)
    .optional(),
});

export interface AcademiaSnapshotPayload {
  content_hash?: string;
  /** Sections copied in full. Synced courses missing from a full timetable are marked dropped. */
  complete_sections?: PortalSection[];
  portal?: string;
  account_alias?: string | null;
  profile?: {
    campus?: string | null;
    program?: string | null;
    department?: string | null;
    specialization?: string | null;
    semester?: number | null;
    section?: string | null;
    batch?: number | null;
    suggested_bio?: string | null;
  } | null;
  batch?: number | null;
  semester?: number | null;
  section?: string | null;
  department?: string | null;
  enrollments?: Array<{
    term: string;
    course_code: string;
    course_title: string;
    slot_label: string;
    room?: string | null;
    course_type?: string | null;
    credits?: number | null;
    faculty_name?: string | null;
    source_type?: string;
    verified_at?: string;
  }>;
  records?: Array<{
    record_type: "attendance" | "marks" | "exam" | "course_status" | "announcement";
    term?: string | null;
    course_code?: string | null;
    title: string;
    metric_value?: number | null;
    metric_max?: number | null;
    percentage?: number | null;
    grade?: string | null;
    exam_date?: string | null;
    start_time?: string | null;
    end_time?: string | null;
    hall?: string | null;
    metadata?: Record<string, unknown>;
    content_hash?: string | null;
    verified_at?: string;
  }>;
}

type SnapshotRecord = NonNullable<AcademiaSnapshotPayload["records"]>[number];

interface StoredRecord {
  id: string;
  record_type: string;
  course_code: string | null;
  title: string;
  metric_value: number | null;
  metric_max: number | null;
  percentage: number | null;
  grade: string | null;
  exam_date: string | null;
  start_time: string | null;
  end_time: string | null;
  hall: string | null;
  metadata: Record<string, unknown> | null;
  source_type: string;
  verified_at: string;
}

const COMPARED = ["metric_value", "metric_max", "grade", "exam_date", "start_time", "end_time", "hall"] as const;

function comparable(value: unknown): string {
  if (value === null || value === undefined) return "";
  // Postgres returns "10:00:00" for a time saved as "10:00".
  const asText = String(value);
  return /^\d{2}:\d{2}:\d{2}$/.test(asText) ? asText.slice(0, 5) : asText;
}

export function recordChanged(
  stored: Pick<StoredRecord, (typeof COMPARED)[number]>,
  next: Partial<Record<(typeof COMPARED)[number], unknown>>
): boolean {
  return COMPARED.some((field) => comparable(stored[field]) !== comparable(next[field]));
}

/** One line a student can read at a glance. */
export function describeRecord(r: SnapshotRecord): string {
  const name = r.title || r.course_code || "Course";
  const assessment = typeof r.metadata?.assessment === "string" ? ` ${r.metadata.assessment}` : "";
  switch (r.record_type) {
    case "marks":
      return r.metric_value === null || r.metric_value === undefined
        ? `${name}${assessment}: absent`
        : `${name}${assessment}: ${r.metric_value}/${r.metric_max}`;
    case "attendance":
      return `${name} attendance: ${r.percentage ?? "no classes yet"}${typeof r.percentage === "number" ? "%" : ""}`;
    case "exam":
      return r.exam_date ? `${name} exam: ${r.exam_date}${r.start_time ? ` ${r.start_time}` : ""}` : `${name} exam: date not announced`;
    case "course_status":
      return `${name} result: ${r.grade ?? "in progress"}`;
    default:
      return name;
  }
}

export async function applyAcademiaSnapshot(
  supabase: Awaited<ReturnType<typeof createRequestSupabase>>,
  uid: string,
  body: AcademiaSnapshotPayload
) {
  const { data: existingProfile } = await supabase
    .from("profiles")
    .select("bio,department,semester,section,batch,campus,program,specialization")
    .eq("id", uid)
    .maybeSingle();

  const p = body.profile ?? {};
  const profileUpdates: Record<string, unknown> = {};
  const campus = p.campus || undefined;
  const program = p.program || undefined;
  const department = p.department || body.department || undefined;
  const specialization = p.specialization || undefined;
  const semester = p.semester ?? body.semester ?? undefined;
  const section = p.section || body.section || undefined;
  const batch = p.batch ?? body.batch ?? undefined;

  if (campus) profileUpdates.campus = campus;
  if (program) profileUpdates.program = program;
  if (department) profileUpdates.department = department;
  if (specialization) profileUpdates.specialization = specialization;
  if (semester && semester >= 1 && semester <= 8) profileUpdates.semester = Number(semester);
  if (section) profileUpdates.section = String(section);
  if (batch === 1 || batch === 2) profileUpdates.batch = Number(batch);
  if (p.suggested_bio && !existingProfile?.bio) profileUpdates.bio = p.suggested_bio;
  if (Object.keys(profileUpdates).length > 0) {
    profileUpdates.onboarding_completed = true;
    const { error } = await supabase.from("profiles").update(profileUpdates).eq("id", uid);
    if (error) throw new Error(`Profile was not saved: ${error.message}`);
  }

  let enrolledCount = 0;
  let droppedCount = 0;
  if (body.enrollments?.length) {
    const rows = body.enrollments.map((e) => ({
      user_id: uid,
      term: e.term || termOn(getTodayIsoIST()),
      course_code: e.course_code.toUpperCase(),
      course_title: e.course_title,
      slot_label: (e.slot_label || "TBA").toUpperCase(),
      room: e.room ?? null,
      course_type: e.course_type ?? null,
      credits: e.credits ?? null,
      faculty_name: e.faculty_name ?? null,
      source_type: e.source_type || "academia_snapshot",
      verified_at: e.verified_at || new Date().toISOString(),
      is_active: true,
    }));
    const { error } = await supabase
      .from("student_enrollments")
      .upsert(rows, { onConflict: "user_id,term,course_code,slot_label" });
    if (error) throw new Error(error.message);
    enrolledCount = rows.length;

    // A full timetable is the truth for its term: retire synced courses that are no longer on it.
    if (body.complete_sections?.includes("timetable")) {
      const terms = Array.from(new Set(rows.map((r) => r.term)));
      const current = new Set(rows.map((r) => `${r.term}|${r.course_code}|${r.slot_label}`));
      const { data: active, error: activeError } = await supabase
        .from("student_enrollments")
        .select("id,term,course_code,course_title,slot_label")
        .eq("user_id", uid)
        .eq("is_active", true)
        .neq("source_type", "manual")
        .in("term", terms);
      if (activeError) throw new Error(activeError.message);
      const dropped = (active ?? []).filter((e) => !current.has(`${e.term}|${e.course_code}|${e.slot_label}`));
      // Losing most courses at once is a page that did not load fully, not a student leaving them.
      if (dropped.length > 0 && dropped.length <= current.size) {
        const { error: dropError } = await supabase
          .from("student_enrollments")
          .update({ is_active: false })
          .in("id", dropped.map((e) => e.id));
        if (dropError) throw new Error(dropError.message);
        droppedCount = dropped.length;
      }
    }
  }

  let recordsCount = 0;
  let updatedCount = 0;
  const changes: string[] = [];
  if (body.records?.length) {
    const types = Array.from(new Set(body.records.map((r) => r.record_type)));
    const { data: storedRows, error: storedError } = await supabase
      .from("student_academic_records")
      .select("id,record_type,course_code,title,metric_value,metric_max,percentage,grade,exam_date,start_time,end_time,hall,metadata,source_type,verified_at")
      .eq("user_id", uid)
      .in("record_type", types)
      .neq("source_type", "manual")
      .order("verified_at", { ascending: false });
    if (storedError) throw new Error(storedError.message);

    const stored = new Map<string, StoredRecord>();
    const duplicates: string[] = [];
    for (const row of (storedRows ?? []) as StoredRecord[]) {
      const key = row.record_type === "announcement" ? `announcement|${row.title}` : portalRecordKey(row);
      // Older imports added a new row for every changed mark. Keep only the newest.
      if (stored.has(key)) duplicates.push(row.id);
      else stored.set(key, row);
    }

    const incoming = new Map<string, SnapshotRecord>();
    for (const r of body.records) {
      incoming.set(r.record_type === "announcement" ? `announcement|${r.title}` : portalRecordKey(r), r);
    }

    const now = new Date().toISOString();
    const inserts: Array<Record<string, unknown>> = [];
    const updates: Array<{ id: string; values: Record<string, unknown> }> = [];
    for (const [key, r] of incoming) {
      const values = {
        title: r.title,
        metric_value: r.metric_value ?? null,
        metric_max: r.metric_max ?? null,
        percentage: r.percentage ?? null,
        grade: r.grade ?? null,
        exam_date: r.exam_date ?? null,
        start_time: r.start_time ?? null,
        end_time: r.end_time ?? null,
        hall: r.hall ?? null,
        metadata: r.metadata ?? {},
        verified_at: r.verified_at || now,
      };
      const digest = createHash("sha256")
        .update(JSON.stringify([key, ...COMPARED.map((f) => comparable(values[f]))]))
        .digest("hex");
      const previous = stored.get(key);
      if (!previous) {
        inserts.push({
          user_id: uid,
          record_type: r.record_type,
          term: r.term ?? null,
          course_code: r.course_code?.toUpperCase() ?? null,
          source_type: "evarsity_snapshot",
          content_hash: digest,
          ...values,
        });
        if (stored.size > 0) changes.push(describeRecord(r));
      } else {
        const changed = recordChanged(previous, values);
        if (changed) {
          changes.push(describeRecord(r));
          updatedCount++;
        }
        updates.push({ id: previous.id, values: { ...values, content_hash: digest } });
      }
    }

    if (inserts.length > 0) {
      const { error } = await supabase.from("student_academic_records").insert(inserts);
      if (error) throw new Error(error.message);
      recordsCount = inserts.length;
    }
    for (let i = 0; i < updates.length; i += 10) {
      const results = await Promise.all(
        updates.slice(i, i + 10).map((u) => supabase.from("student_academic_records").update(u.values).eq("id", u.id))
      );
      const failed = results.find((r) => r.error);
      if (failed?.error) throw new Error(failed.error.message);
    }
    if (duplicates.length > 0) {
      const { error } = await supabase.from("student_academic_records").delete().in("id", duplicates);
      if (error) throw new Error(error.message);
    }
  }

  if (changes.length > 0) {
    const listed = changes.slice(0, 3).join(", ");
    await supabase.from("notifications").insert({
      user_id: uid,
      kind: "academic_update",
      title: changes.length === 1 ? "1 academic update" : `${changes.length} academic updates`,
      body: changes.length > 3 ? `${listed}, and ${changes.length - 3} more` : listed,
      deep_link: "/academics",
    });
  }

  const { data: connection } = await supabase.from("academia_connections").select("scope").eq("user_id", uid).maybeSingle();
  const before = (connection?.scope as { consented_at?: string; sections?: Record<string, string> } | null) ?? {};
  const sections = { ...before.sections };
  if (body.enrollments?.length) sections.timetable = new Date().toISOString();
  for (const r of body.records ?? []) sections[r.record_type] = new Date().toISOString();
  const { error: connectionError } = await supabase.from("academia_connections").upsert(
    {
      user_id: uid,
      portal: body.portal || "academia+evarsity",
      alias: body.account_alias || null,
      sync_status: "synced",
      last_sync_at: new Date().toISOString(),
      last_checked_at: new Date().toISOString(),
      ...(changes.length > 0 || droppedCount > 0 ? { last_change_at: new Date().toISOString() } : {}),
      sync_error: null,
      needs_user_action: null,
      last_content_hash: body.content_hash || null,
      scope: { campus, program, department, semester, section, batch, consented_at: before.consented_at, sections },
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id" }
  );
  if (connectionError) throw new Error(connectionError.message);

  const { data: meetings } = await supabase
    .from("meetings")
    .select("id,title,starts_at,ends_at")
    .eq("host_id", uid)
    .in("status", ["pending", "confirmed"])
    .gte("ends_at", new Date().toISOString());

  const allConflicts = [];
  const activeBatch = batch ?? existingProfile?.batch;
  if (activeBatch && body.enrollments?.length && meetings?.length) {
    const today = new Date(`${getTodayIsoIST()}T00:00:00+05:30`);
    for (let i = 0; i < 14; i++) {
      const iso = getTodayIsoIST(new Date(today.getTime() + i * 86400000));
      const cls = deriveClassesForDate(iso, activeBatch, body.enrollments);
      const blocks = cls.classes.map((c) => ({
        starts_at: c.starts_at,
        ends_at: c.ends_at,
        reason: "class" as const,
        label: `${c.course_code} ${c.course_title}`,
      }));
      allConflicts.push(...detectScheduleConflicts(blocks, meetings));
    }
  }

  if (allConflicts.length > 0) {
    await supabase.from("academic_change_events").insert({
      user_id: uid,
      change_type: "timetable_conflict_detected",
      summary: `${allConflicts.length} scheduled meeting(s) overlap with synced SRM classes.`,
      affected_meeting_ids: allConflicts.map((c) => c.meetingId),
      proposal: { conflicts: allConflicts },
      status: "pending",
    });
    await supabase.from("notifications").insert({
      user_id: uid,
      kind: "schedule_conflict",
      title: "Academic change conflicts with meeting",
      body: `${allConflicts.length} meeting(s) overlap with your synced timetable. Review rescheduling proposals.`,
      deep_link: "/academics",
      dedup_key: `conflict-${uid}-${body.content_hash ?? Date.now()}`,
    });
  }

  return {
    ok: true,
    updated_profile_fields: Object.keys(profileUpdates).filter((k) => k !== "onboarding_completed"),
    profile: profileUpdates,
    imported_enrollments: enrolledCount,
    dropped_enrollments: droppedCount,
    imported_records: recordsCount + updatedCount,
    new_records: recordsCount,
    updated_records: updatedCount,
    changes: changes.slice(0, 20),
    conflicts_detected: allConflicts.length,
    conflicts: allConflicts,
  };
}
