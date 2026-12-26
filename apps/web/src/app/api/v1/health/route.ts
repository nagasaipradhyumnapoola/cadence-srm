import { emailIsOn } from "@/lib/email";
import { NextResponse } from "next/server";
import { getVerifiedCalendarStats, getCalendarDay, getTodayIsoIST } from "@cadence/shared";
import { createAnonSupabase } from "@/lib/supabase/server";
import { probeLlmHealth } from "@/lib/ai/client";
import { checkPyqHealth } from "@/lib/ai/pyq-client";

export const dynamic = "force-dynamic";

export async function GET() {
  const supabase = createAnonSupabase();
  const [llm, pyq, calCount, evtCount] = await Promise.all([
    probeLlmHealth(),
    checkPyqHealth(),
    supabase.from("academic_calendar_days").select("id", { count: "exact", head: true }),
    supabase.from("discovered_events").select("id", { count: "exact", head: true }),
  ]);

  const todayIso = getTodayIsoIST();
  const today = getCalendarDay(todayIso);

  return NextResponse.json({
    ok: true,
    service: "cadence-srm-api",
    timestamp: new Date().toISOString(),
    today_ist: todayIso,
    day_order: today?.day_order ?? null,
    today_status: today?.status ?? "unknown",
    database: {
      connected: !calCount.error,
      calendar_rows: calCount.count ?? 0,
      verified_events: evtCount.count ?? 0,
      error: calCount.error?.message ?? null,
    },
    llm,
    email: { on: emailIsOn() },
    pyq_api: pyq,
    verified_dataset: getVerifiedCalendarStats(),
  });
}
