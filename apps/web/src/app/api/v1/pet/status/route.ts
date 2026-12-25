import { NextResponse } from "next/server";
import { deriveClassesForDate, derivePetMood, getCalendarDay, getIstHour, getTodayIsoIST } from "@cadence/shared";
import { createRequestSupabase } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const todayIso = getTodayIsoIST();
  const today = getCalendarDay(todayIso);
  const hourIST = getIstHour();

  const supabase = await createRequestSupabase(req);
  const { data: auth } = await supabase.auth.getUser();

  if (!auth.user) {
    const snap = derivePetMood({
      hourIST,
      pendingInvites: 0,
      nextClassInMin: null,
      attendanceAlertCount: 0,
      dayOrder: today?.day_order ?? null,
    });
    return NextResponse.json({
      petName: "Pip",
      theme: "teal",
      signedIn: false,
      today: todayIso,
      ...snap,
    });
  }

  const uid = auth.user.id;
  const [profRes, enrRes, pendingRes, attRes, runRes] = await Promise.all([
    supabase.from("profiles").select("pet_name,pet_theme,batch,full_name").eq("id", uid).maybeSingle(),
    supabase.from("student_enrollments").select("*").eq("user_id", uid).eq("is_active", true),
    supabase.from("meetings").select("id", { count: "exact", head: true }).eq("host_id", uid).eq("status", "pending"),
    supabase.from("student_academic_records").select("percentage").eq("user_id", uid).eq("record_type", "attendance"),
    supabase.from("agent_runs").select("id", { count: "exact", head: true }).eq("user_id", uid).eq("status", "running"),
  ]);

  const cls = deriveClassesForDate(
    todayIso,
    profRes.data?.batch ?? null,
    (enrRes.data ?? []).map((e) => ({
      course_code: e.course_code,
      course_title: e.course_title,
      slot_label: e.slot_label,
      room: e.room,
      term: e.term,
    }))
  );
  const nowMs = Date.now();
  const upcomingCls = cls.classes.find((c) => Date.parse(c.starts_at) > nowMs);
  const nextClassInMin = upcomingCls ? Math.round((Date.parse(upcomingCls.starts_at) - nowMs) / 60000) : null;
  const attAlerts = (attRes.data ?? []).filter((a) => typeof a.percentage === "number" && a.percentage < 75).length;

  const snap = derivePetMood({
    hourIST,
    pendingInvites: pendingRes.count ?? 0,
    nextClassInMin,
    attendanceAlertCount: attAlerts,
    isAgentRunning: (runRes.count ?? 0) > 0,
    dayOrder: today?.day_order ?? null,
  });

  return NextResponse.json({
    petName: profRes.data?.pet_name || "Pip",
    theme: profRes.data?.pet_theme || "teal",
    signedIn: true,
    today: todayIso,
    nextClass: upcomingCls ?? null,
    ...snap,
  });
}
