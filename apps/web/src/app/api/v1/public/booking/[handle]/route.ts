import { NextResponse } from "next/server";
import { getTodayIsoIST } from "@cadence/shared";
import { addDays, loadBookingContext, openDays } from "@/lib/booking";
import { createAnonSupabase } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/** One database call shows at most 45 days of someone's schedule. */
const MAX_DAYS = 42;

export async function GET(req: Request, context: { params: Promise<{ handle: string }> }) {
  const { handle } = await context.params;
  const params = new URL(req.url).searchParams;
  const slug = params.get("slug");
  const today = getTodayIsoIST();
  const asked = params.get("from") ?? params.get("date") ?? today;
  const valid = /^\d{4}-\d{2}-\d{2}$/.test(asked) && !Number.isNaN(Date.parse(asked));
  const from = valid && asked > today ? asked : today;
  const count = Math.min(Math.max(Math.trunc(Number(params.get("days")) || 1), 1), MAX_DAYS);

  let data;
  try {
    data = await loadBookingContext(createAnonSupabase(), {
      handle,
      slug,
      token: params.get("token"),
      manage: params.get("manage"),
      from,
      to: addDays(from, count - 1),
    });
  } catch (err) {
    console.error("booking page", err);
    return NextResponse.json({ error: "The booking page could not load. Try again." }, { status: 502 });
  }
  if (!data) return NextResponse.json({ error: "Booking profile not found" }, { status: 404 });

  const type = slug ? data.event_types.find((e) => e.slug === slug) : undefined;
  if (slug && !type) return NextResponse.json({ error: "This booking link is unavailable or expired." }, { status: 404 });

  return NextResponse.json({
    profile: data.profile,
    event_types: data.event_types,
    selected_event_type: type ?? null,
    last_day: type ? addDays(today, type.booking_window_days ?? 30) : null,
    days: type ? openDays(data, type, from, count) : [],
  });
}
