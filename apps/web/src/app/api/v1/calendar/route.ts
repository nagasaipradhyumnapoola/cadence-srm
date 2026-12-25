import { NextResponse } from "next/server";
import { getCalendarDay, getTodayIsoIST, getUpcomingMilestones, getVerifiedCalendarStats, deriveClassesForDate } from "@cadence/shared";
import { createRequestSupabase } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const start = url.searchParams.get("start") || "2026-07-01";
  const end = url.searchParams.get("end") || "2027-06-30";
  const dateParam = url.searchParams.get("date") || getTodayIsoIST();

  const supabase = await createRequestSupabase(req);
  const [calRes, diffRes, userRes] = await Promise.all([
    supabase
      .from("academic_calendar_days")
      .select("date,weekday,term,day_order,status,event_title,source_url,verified_at")
      .gte("date", start)
      .lte("date", end)
      .order("date", { ascending: true }),
    supabase
      .from("calendar_reconciliation_diffs")
      .select("date,field,canonical_value,secondary_value,canonical_source,secondary_source,resolution")
      .order("date", { ascending: true }),
    supabase.auth.getUser(),
  ]);

  let personalEvents: unknown[] = [];
  let derivedClasses: unknown[] = [];
  let academicKnown = false;

  if (userRes.data.user) {
    const uid = userRes.data.user.id;
    const [peRes, profRes, enrRes] = await Promise.all([
      supabase
        .from("personal_events")
        .select("*")
        .eq("user_id", uid)
        .gte("starts_at", `${start}T00:00:00+05:30`)
        .lte("ends_at", `${end}T23:59:59+05:30`)
        .order("starts_at", { ascending: true }),
      supabase.from("profiles").select("batch").eq("id", uid).maybeSingle(),
      supabase.from("student_enrollments").select("*").eq("user_id", uid).eq("is_active", true),
    ]);
    personalEvents = peRes.data ?? [];
    const cls = deriveClassesForDate(
      dateParam,
      profRes.data?.batch ?? null,
      (enrRes.data ?? []).map((e) => ({
        course_code: e.course_code,
        course_title: e.course_title,
        slot_label: e.slot_label,
        room: e.room,
        course_type: e.course_type,
        term: e.term,
      }))
    );
    derivedClasses = cls.classes;
    academicKnown = cls.academicKnown;
  }

  const today = getCalendarDay(dateParam);
  return NextResponse.json({
    timezone: "Asia/Kolkata",
    selected_date: dateParam,
    selected_day: today,
    stats: getVerifiedCalendarStats(),
    upcoming_milestones: getUpcomingMilestones(getTodayIsoIST(), 8),
    calendar_days: calRes.data ?? [],
    reconciliation_diffs: diffRes.data ?? [],
    personal_events: personalEvents,
    derived_classes_for_date: derivedClasses,
    academic_timetable_known: academicKnown,
  });
}
