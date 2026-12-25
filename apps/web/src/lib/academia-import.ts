import { detectScheduleConflicts, deriveClassesForDate, getTodayIsoIST } from "@cadence/shared";
import type { createRequestSupabase } from "@/lib/supabase/server";

export interface AcademiaSnapshotPayload {
  content_hash?: string;
  portal?: string;
  account_alias?: string;
  profile?: {
    campus?: string;
    program?: string;
    department?: string;
    specialization?: string;
    semester?: number | null;
    section?: string | null;
    batch?: number | null;
    suggested_bio?: string | null;
  };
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
    await supabase.from("profiles").update(profileUpdates).eq("id", uid);
  }

  let enrolledCount = 0;
  if (body.enrollments?.length) {
    const rows = body.enrollments.map((e) => ({
      user_id: uid,
      term: e.term || "2026-27-odd",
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
  }

  let recordsCount = 0;
  if (body.records?.length) {
    const { data: existingHashes } = await supabase
      .from("student_academic_records")
      .select("content_hash")
      .eq("user_id", uid)
      .not("content_hash", "is", null);
    const seen = new Set((existingHashes ?? []).map((x) => x.content_hash));

    const toInsert = body.records
      .filter((r) => !r.content_hash || !seen.has(r.content_hash))
      .map((r) => ({
        user_id: uid,
        record_type: r.record_type,
        term: r.term ?? null,
        course_code: r.course_code?.toUpperCase() ?? null,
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
        source_type: "evarsity_snapshot",
        content_hash: r.content_hash ?? null,
        verified_at: r.verified_at || new Date().toISOString(),
      }));

    if (toInsert.length > 0) {
      const { error } = await supabase.from("student_academic_records").insert(toInsert);
      if (error) throw new Error(error.message);
      recordsCount = toInsert.length;
    }
  }

  await supabase.from("academia_connections").upsert(
    {
      user_id: uid,
      portal: body.portal || "academia+evarsity",
      alias: body.account_alias || null,
      sync_status: "synced",
      last_sync_at: new Date().toISOString(),
      last_content_hash: body.content_hash || null,
      scope: { campus, program, department, semester, section, batch },
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id" }
  );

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
    imported_records: recordsCount,
    conflicts_detected: allConflicts.length,
    conflicts: allConflicts,
  };
}
