import { NextResponse } from "next/server";
import { computeDailySlots, findMutualFreeSlots, getTodayIsoIST, type AvailabilityRuleInput, type ExistingBusyBlock } from "@cadence/shared";
import { createRequestSupabase } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const dateIso = url.searchParams.get("date") || getTodayIsoIST();
  const duration = Math.min(Math.max(Number(url.searchParams.get("duration") || 30), 10), 240);
  const bufferBefore = Math.max(Number(url.searchParams.get("buffer_before") || 0), 0);
  const bufferAfter = Math.max(Number(url.searchParams.get("buffer_after") || 0), 0);

  const supabase = await createRequestSupabase(req);
  const { data: authData } = await supabase.auth.getUser();
  if (!authData.user) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }
  const uid = authData.user.id;

  const dayStart = `${dateIso}T00:00:00+05:30`;
  const dayEnd = `${dateIso}T23:59:59+05:30`;

  const [profRes, enrRes, rulesRes, mtgRes, peRes] = await Promise.all([
    supabase.from("profiles").select("batch").eq("id", uid).maybeSingle(),
    supabase.from("student_enrollments").select("*").eq("user_id", uid).eq("is_active", true),
    supabase.from("availability_rules").select("*").eq("user_id", uid).eq("is_active", true),
    supabase
      .from("meetings")
      .select("title,starts_at,ends_at,status")
      .eq("host_id", uid)
      .in("status", ["pending", "confirmed"])
      .gte("ends_at", dayStart)
      .lte("starts_at", dayEnd),
    supabase
      .from("personal_events")
      .select("title,category,starts_at,ends_at,is_protected")
      .eq("user_id", uid)
      .eq("is_protected", true)
      .gte("ends_at", dayStart)
      .lte("starts_at", dayEnd),
  ]);

  const busyBlocks: ExistingBusyBlock[] = [
    ...(mtgRes.data ?? []).map((m) => ({
      starts_at: m.starts_at,
      ends_at: m.ends_at,
      reason: "meeting" as const,
      label: m.title,
    })),
    ...(peRes.data ?? []).map((p) => ({
      starts_at: p.starts_at,
      ends_at: p.ends_at,
      reason: p.category === "study" || p.category === "exam_prep" ? ("protected_study" as const) : ("personal" as const),
      label: p.title,
    })),
  ];

  const rules: AvailabilityRuleInput[] = (rulesRes.data ?? []).map((r) => ({
    day_of_week: r.day_of_week,
    start_time: String(r.start_time),
    end_time: String(r.end_time),
    rule_kind: r.rule_kind,
    label: r.label,
    is_active: r.is_active,
  }));

  const result = computeDailySlots({
    dateIso,
    durationMinutes: duration,
    bufferBeforeMin: bufferBefore,
    bufferAfterMin: bufferAfter,
    stepMinutes: 30,
    batch: profRes.data?.batch ?? null,
    enrollments: (enrRes.data ?? []).map((e) => ({
      course_code: e.course_code,
      course_title: e.course_title,
      slot_label: e.slot_label,
      room: e.room,
      course_type: e.course_type,
      term: e.term,
    })),
    rules,
    busyBlocks,
    requireAcademicVerification: true,
  });

  return NextResponse.json(result);
}

/**
 * Group availability intersection: checks mutual confirmed-free slots across handles.
 */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as {
    date?: string;
    duration?: number;
    handles?: string[];
  };
  const dateIso = body.date || getTodayIsoIST();
  const duration = Math.min(Math.max(Number(body.duration || 45), 15), 180);
  const handles = (body.handles ?? []).map((h) => h.trim().toLowerCase()).filter(Boolean).slice(0, 8);

  if (handles.length === 0) {
    return NextResponse.json({ error: "Provide at least one Cadence handle" }, { status: 400 });
  }

  const supabase = await createRequestSupabase(req);
  const dayStart = `${dateIso}T00:00:00+05:30`;
  const dayEnd = `${dateIso}T23:59:59+05:30`;

  const contexts = await Promise.all(
    handles.map((handle) =>
      supabase.rpc("get_public_booking_context", {
        p_handle: handle,
        p_range_start: dayStart,
        p_range_end: dayEnd,
      })
    )
  );

  const perPerson = [];
  const summary = [];

  for (let i = 0; i < handles.length; i++) {
    const ctx = contexts[i].data as
      | {
          error?: string;
          profile?: { full_name: string; handle: string };
          busy_intervals?: Array<{ starts_at: string; ends_at: string; reason_kind: string }>;
          availability_rules?: AvailabilityRuleInput[];
          academic_timetable_connected?: boolean;
          classes_included?: boolean;
        }
      | null;
    if (!ctx || ctx.error) {
      summary.push({ handle: handles[i], found: false });
      continue;
    }
    const computed = computeDailySlots({
      dateIso,
      durationMinutes: duration,
      stepMinutes: 30,
      rules: ctx.availability_rules ?? [],
      busyBlocks: (ctx.busy_intervals ?? []).map((b) => ({
        starts_at: b.starts_at,
        ends_at: b.ends_at,
        reason: "meeting",
      })),
      // Until the database returns class hours, teaching hours stay "unknown" instead of looking free.
      requireAcademicVerification: !(ctx.academic_timetable_connected && ctx.classes_included),
    });
    perPerson.push(computed.slots);
    summary.push({
      handle: handles[i],
      name: ctx.profile?.full_name ?? handles[i],
      found: true,
      academic_connected: Boolean(ctx.academic_timetable_connected),
      free_count: computed.slots.filter((s) => s.status === "free").length,
    });
  }

  const mutual = findMutualFreeSlots(perPerson);
  return NextResponse.json({
    date: dateIso,
    duration,
    participants: summary,
    mutual_slots: mutual,
  });
}
