import { NextResponse } from "next/server";
import { detectScheduleConflicts, deriveClassesForDate, getTodayIsoIST } from "@cadence/shared";
import { createRequestSupabase } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const supabase = await createRequestSupabase(req);
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }
  const uid = auth.user.id;
  const body = (await req.json().catch(() => null)) as {
    content_hash?: string;
    portal?: string;
    batch?: number;
    semester?: number;
    section?: string;
    enrollments?: Array<{
      term: string;
      course_code: string;
      course_title: string;
      slot_label: string;
      room?: string | null;
      course_type?: string | null;
    }>;
    records?: Array<{
      record_type: "attendance" | "marks" | "exam" | "course_status" | "announcement";
      term?: string;
      course_code?: string;
      title: string;
      metric_value?: number;
      metric_max?: number;
      percentage?: number;
      grade?: string;
      exam_date?: string;
    }>;
  } | null;

  if (!body) {
    return NextResponse.json({ error: "Invalid snapshot payload" }, { status: 400 });
  }

  // Never allow passwords or cookies through this endpoint
  if (body.batch || body.semester || body.section) {
    await supabase
      .from("profiles")
      .update({
        ...(body.batch ? { batch: body.batch } : {}),
        ...(body.semester ? { semester: body.semester } : {}),
        ...(body.section ? { section: body.section } : {}),
      })
      .eq("id", uid);
  }

  let enrolledCount = 0;
  if (body.enrollments?.length) {
    const rows = body.enrollments.map((e) => ({
      user_id: uid,
      term: e.term || "2026-27-even",
      course_code: e.course_code.toUpperCase(),
      course_title: e.course_title,
      slot_label: e.slot_label.toUpperCase(),
      room: e.room ?? null,
      course_type: e.course_type ?? null,
      source_type: "academia_snapshot",
      verified_at: new Date().toISOString(),
      is_active: true,
    }));
    const { error } = await supabase
      .from("student_enrollments")
      .upsert(rows, { onConflict: "user_id,term,course_code,slot_label" });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    enrolledCount = rows.length;
  }

  let recordsCount = 0;
  if (body.records?.length) {
    const rows = body.records.map((r) => ({
      user_id: uid,
      record_type: r.record_type,
      term: r.term ?? "2026-27-even",
      course_code: r.course_code?.toUpperCase() ?? null,
      title: r.title,
      metric_value: r.metric_value ?? null,
      metric_max: r.metric_max ?? null,
      percentage: r.percentage ?? null,
      grade: r.grade ?? null,
      exam_date: r.exam_date ?? null,
      source_type: "evarsity_snapshot",
      verified_at: new Date().toISOString(),
    }));
    const { error } = await supabase.from("student_academic_records").insert(rows);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    recordsCount = rows.length;
  }

  await supabase.from("academia_connections").upsert(
    {
      user_id: uid,
      portal: body.portal || "academia+evarsity",
      sync_status: "synced",
      last_sync_at: new Date().toISOString(),
      last_content_hash: body.content_hash || null,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id" }
  );

  // Recalculate next 14 days for conflicts against existing meetings
  const { data: meetings } = await supabase
    .from("meetings")
    .select("id,title,starts_at,ends_at")
    .eq("host_id", uid)
    .in("status", ["pending", "confirmed"])
    .gte("ends_at", new Date().toISOString());

  const allConflicts = [];
  if (body.batch && body.enrollments?.length && meetings?.length) {
    const today = new Date(`${getTodayIsoIST()}T00:00:00+05:30`);
    for (let i = 0; i < 14; i++) {
      const iso = new Date(today.getTime() + i * 86400000).toISOString().slice(0, 10);
      const cls = deriveClassesForDate(iso, body.batch, body.enrollments);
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
      summary: `${allConflicts.length} scheduled meeting(s) now overlap with imported SRM classes.`,
      affected_meeting_ids: allConflicts.map((c) => c.meetingId),
      proposal: { conflicts: allConflicts },
      status: "pending",
    });
    await supabase.from("notifications").insert({
      user_id: uid,
      kind: "schedule_conflict",
      title: "Academic change conflicts with meeting",
      body: `${allConflicts.length} meeting(s) overlap with your newly synced timetable. Review rescheduling proposals.`,
      deep_link: "/academics",
      dedup_key: `conflict-${uid}-${body.content_hash ?? Date.now()}`,
    });
  }

  return NextResponse.json({
    ok: true,
    imported_enrollments: enrolledCount,
    imported_records: recordsCount,
    conflicts_detected: allConflicts.length,
    conflicts: allConflicts,
  });
}
