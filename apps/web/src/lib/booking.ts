import type { SupabaseClient } from "@supabase/supabase-js";
import { computeDailySlots, getTodayIsoIST, type AvailabilityRuleInput } from "@cadence/shared";

export interface BookingQuestion {
  id: string;
  label: string;
  required: boolean;
}

export interface BookingType {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  duration_minutes: number;
  kind: string;
  max_attendees: number;
  location_value: string;
  color: string;
  buffer_before_min?: number;
  buffer_after_min?: number;
  min_notice_min?: number;
  booking_window_days?: number;
  invitee_questions?: BookingQuestion[];
  requires_approval?: boolean;
}

interface DateOverride {
  date: string;
  kind: "off" | "hours";
  start_time: string | null;
  end_time: string | null;
}

export interface BookingContext {
  profile: { id: string; handle: string; full_name: string };
  event_types: BookingType[];
  busy_intervals?: Array<{ starts_at: string; ends_at: string; same_session?: boolean }>;
  availability_rules?: AvailabilityRuleInput[];
  academic_timetable_connected?: boolean;
  classes_included?: boolean;
  seats?: Array<{ starts_at: string; seats_left: number }>;
  full_dates?: string[];
  date_overrides?: DateOverride[];
}

export interface OpenTime {
  starts_at: string;
  ends_at: string;
  seats_left?: number;
}

export interface BookingDay {
  date: string;
  times: OpenTime[];
  /** Class hours are left out because the timetable is not in Cadence yet. */
  classes_unknown: boolean;
}

export const addDays = (dateIso: string, n: number) => new Date(Date.parse(`${dateIso}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

/** What one person's booking page may show between two dates. Null when there is no such person. */
export async function loadBookingContext(
  supabase: SupabaseClient,
  input: { handle: string; slug?: string | null; token?: string | null; manage?: string | null; from: string; to: string }
): Promise<BookingContext | null> {
  const range = { p_range_start: `${input.from}T00:00:00+05:30`, p_range_end: `${input.to}T23:59:59+05:30` };
  const now = await supabase.rpc("booking_page", {
    p_handle: input.handle,
    p_slug: input.slug || null,
    p_token: input.token || null,
    p_manage: input.manage || null,
    ...range,
  });
  // A database without the booking update still answers the older function.
  const { data, error } =
    now.error?.code === "PGRST202"
      ? await supabase.rpc("get_public_booking_context", { p_handle: input.handle, p_slug: input.slug || null, p_token: input.token || null, ...range })
      : now;
  if (error) throw new Error(error.message);
  return !data || data.error ? null : (data as BookingContext);
}

export function dayOverride(overrides: DateOverride[] | undefined, date: string) {
  const o = overrides?.find((x) => x.date === date);
  if (!o) return null;
  return o.kind === "off" ? ("off" as const) : { start_time: String(o.start_time), end_time: String(o.end_time) };
}

/** Free start times for each day, by the same rules the database checks when someone books. */
export function openDays(context: BookingContext, type: BookingType, from: string, count: number, nowMs = Date.now()): BookingDay[] {
  const lastDay = addDays(getTodayIsoIST(new Date(nowMs)), type.booking_window_days ?? 30);
  const busy = context.busy_intervals ?? [];
  const classesUnknown = !(context.academic_timetable_connected && context.classes_included);

  return Array.from({ length: count }, (_, i) => addDays(from, i)).map((date) => {
    if (date > lastDay || context.full_dates?.includes(date)) return { date, times: [], classes_unknown: false };
    const slots = (blocks: typeof busy) =>
      computeDailySlots({
        dateIso: date,
        durationMinutes: type.duration_minutes,
        bufferBeforeMin: type.buffer_before_min ?? 0,
        bufferAfterMin: type.buffer_after_min ?? 0,
        minNoticeMin: type.min_notice_min ?? 60,
        stepMinutes: type.duration_minutes >= 45 ? 30 : 15,
        nowMs,
        rules: context.availability_rules ?? [],
        busyBlocks: blocks.map((b) => ({ starts_at: b.starts_at, ends_at: b.ends_at, reason: "meeting" as const })),
        dayOverride: dayOverride(context.date_overrides, date),
        // Until the database returns class hours, teaching hours stay "unknown" instead of looking free.
        requireAcademicVerification: classesUnknown,
      }).slots;

    const all = slots(busy);
    const times: OpenTime[] = all
      .filter((s) => s.status === "free")
      .map((s) => ({ starts_at: s.starts_at, ends_at: s.ends_at, ...(type.kind === "group" ? { seats_left: type.max_attendees } : {}) }));

    // A group session that already has people is open again at its own start time while seats are left.
    for (const session of context.seats ?? []) {
      const start = Date.parse(session.starts_at);
      const own = slots(busy.filter((b) => !(b.same_session && Date.parse(b.starts_at) === start))).find((s) => Date.parse(s.starts_at) === start);
      if (own?.status === "free") times.push({ starts_at: own.starts_at, ends_at: own.ends_at, seats_left: session.seats_left });
    }
    times.sort((a, b) => a.starts_at.localeCompare(b.starts_at));
    return { date, times, classes_unknown: all.some((s) => s.status === "unknown") };
  });
}
