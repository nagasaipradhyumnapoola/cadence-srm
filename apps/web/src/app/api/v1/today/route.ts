import { NextResponse } from "next/server";
import { attendanceOutlook, currentAttendance, currentTermCourses, deriveClassesForDate, getCalendarDay, getTodayIsoIST, semesterState } from "@cadence/shared";
import { createRequestSupabase } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const addDays = (date: string, n: number) => new Date(Date.parse(`${date}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

/** Today's day order, and for a signed-in student their classes, next class day and attendance. */
export async function GET(req: Request) {
  const today = getTodayIsoIST();
  const day = getCalendarDay(today);
  const base = { today, day_order: day?.day_order ?? null, status: day?.status ?? "outside_verified_calendar", title: day?.event_title ?? null };

  const supabase = await createRequestSupabase(req);
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ ...base, signed_in: false });

  const uid = auth.user.id;
  const [profile, enrollments, records, pending] = await Promise.all([
    supabase.from("profiles").select("batch,semester").eq("id", uid).maybeSingle(),
    supabase.from("student_enrollments").select("course_code,course_title,slot_label,room,term").eq("user_id", uid).eq("is_active", true),
    supabase.from("student_academic_records").select("course_code,title,metric_value,metric_max,percentage").eq("user_id", uid).eq("record_type", "attendance"),
    supabase.from("meetings").select("id", { count: "exact", head: true }).eq("host_id", uid).eq("status", "pending"),
  ]);
  const error = profile.error ?? enrollments.error ?? records.error;
  if (error) return NextResponse.json({ error: "Your data did not load. Try again." }, { status: 503 });

  const batch = profile.data?.batch ?? null;
  const courses = enrollments.data ?? [];
  const now = deriveClassesForDate(today, batch, courses);

  // The next day that has classes, within two weeks.
  let next: { date: string; day_order: number | null; classes: typeof now.classes } | null = null;
  for (let i = 1; i <= 14 && !next; i++) {
    const date = addDays(today, i);
    const derived = deriveClassesForDate(date, batch, courses);
    if (derived.classes.length) next = { date, day_order: derived.dayOrder, classes: derived.classes };
  }

  const attendance = currentAttendance(records.data ?? [], currentTermCourses(courses, today)).flatMap((r) => {
    const present = Number(r.metric_value);
    const conducted = Number(r.metric_max);
    if (!r.metric_max || !Number.isFinite(present) || !Number.isFinite(conducted) || conducted <= 0) return [];
    return [{ course_code: r.course_code, title: r.title, present, conducted, percentage: Math.round((present / conducted) * 1000) / 10, ...attendanceOutlook(present, conducted) }];
  });

  return NextResponse.json({
    ...base,
    signed_in: true,
    has_courses: courses.length > 0,
    has_batch: Boolean(batch),
    semester: semesterState(profile.data?.semester, today),
    classes: now.classes,
    next,
    attendance: attendance.sort((a, b) => a.percentage - b.percentage),
    pending_meetings: pending.count ?? 0,
  });
}
