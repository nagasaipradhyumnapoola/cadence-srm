import { NextResponse } from "next/server";
import { computeDailySlots, getTodayIsoIST, type AvailabilityRuleInput } from "@cadence/shared";
import { createAnonSupabase } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function GET(
  req: Request,
  context: { params: Promise<{ handle: string }> }
) {
  const { handle } = await context.params;
  const url = new URL(req.url);
  const slug = url.searchParams.get("slug");
  const token = url.searchParams.get("token");
  const dateIso = url.searchParams.get("date") || getTodayIsoIST();

  const supabase = createAnonSupabase();
  const rangeStart = `${dateIso}T00:00:00+05:30`;
  const rangeEnd = `${dateIso}T23:59:59+05:30`;

  const { data, error } = await supabase.rpc("get_public_booking_context", {
    p_handle: handle,
    p_slug: slug || null,
    p_token: token || null,
    p_range_start: rangeStart,
    p_range_end: rangeEnd,
  });

  if (error || !data || data.error === "not_found") {
    return NextResponse.json({ error: "Booking profile not found" }, { status: 404 });
  }

  const eventTypes = (data.event_types ?? []) as Array<{
    id: string;
    slug: string;
    title: string;
    duration_minutes: number;
    buffer_before_min: number;
    buffer_after_min: number;
    min_notice_min: number;
  }>;
  const activeEt = slug ? eventTypes.find((e) => e.slug === slug) ?? eventTypes[0] : eventTypes[0];

  const slotsResult = activeEt
    ? computeDailySlots({
        dateIso,
        durationMinutes: activeEt.duration_minutes,
        bufferBeforeMin: activeEt.buffer_before_min ?? 0,
        bufferAfterMin: activeEt.buffer_after_min ?? 0,
        minNoticeMin: activeEt.min_notice_min ?? 60,
        stepMinutes: activeEt.duration_minutes >= 45 ? 30 : 15,
        rules: (data.availability_rules ?? []) as AvailabilityRuleInput[],
        busyBlocks: ((data.busy_intervals ?? []) as Array<{ starts_at: string; ends_at: string }>).map(
          (b) => ({
            starts_at: b.starts_at,
            ends_at: b.ends_at,
            reason: "meeting",
          })
        ),
        // Until the database returns class hours, teaching hours stay "unknown" instead of looking free.
        requireAcademicVerification: !(data.academic_timetable_connected && data.classes_included),
      })
    : null;

  return NextResponse.json({
    profile: data.profile,
    event_types: eventTypes,
    selected_event_type: activeEt ?? null,
    academic_timetable_connected: data.academic_timetable_connected,
    availability: slotsResult,
  });
}
