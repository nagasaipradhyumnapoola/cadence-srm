import { NextResponse } from "next/server";
import { getTodayIsoIST } from "@cadence/shared";
import { runEventDiscovery } from "@/lib/event-discovery";
import { freshEvents, notOver, withFresh } from "@/lib/event-finder";
import { createRequestSupabase } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: Request) {
  const url = new URL(req.url);
  const scope = url.searchParams.get("scope");
  const category = url.searchParams.get("category");
  const q = url.searchParams.get("q")?.trim();

  const supabase = await createRequestSupabase(req);
  let query = supabase
    .from("discovered_events")
    .select("*")
    .eq("verified", true)
    .order("starts_at", { ascending: true });

  if (scope === "internal" || scope === "external") query = query.eq("scope", scope);
  if (category && category !== "all") query = query.eq("category", category);
  if (q) query = query.ilike("title", `%${q}%`);

  const wantsFresh = url.searchParams.get("fresh") === "1";
  const [found, evRes, srcRes, runRes] = await Promise.all([
    wantsFresh ? freshEvents(getTodayIsoIST()) : [],
    query,
    supabase.from("event_sources").select("*").order("scope", { ascending: false }),
    supabase
      .from("agent_runs")
      .select("id,status,steps,output,started_at,finished_at")
      .eq("agent_name", "event_discovery")
      .order("started_at", { ascending: false })
      .limit(5),
  ]);

  const matching = found.filter(
    (e) =>
      ((scope !== "internal" && scope !== "external") || e.scope === scope) &&
      (!category || category === "all" || e.category === category) &&
      (!q || e.title.toLowerCase().includes(q.toLowerCase()))
  );
  return NextResponse.json({
    events: withFresh(notOver(evRes.data ?? []), matching),
    sources: srcRes.data ?? [],
    recent_runs: runRes.data ?? [],
  });
}

export async function POST(req: Request) {
  const supabase = await createRequestSupabase(req);
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) {
    return NextResponse.json({ error: "Sign in to refresh events." }, { status: 401 });
  }
  try {
    const { runId, steps, output, events } = await runEventDiscovery({
      reader: supabase,
      writer: supabase,
      userId: auth.user.id,
    });
    return NextResponse.json({ ok: true, run_id: runId, steps, output, events });
  } catch (err) {
    console.error("Event discovery failed", err);
    return NextResponse.json({ error: "Could not refresh events right now." }, { status: 502 });
  }
}
