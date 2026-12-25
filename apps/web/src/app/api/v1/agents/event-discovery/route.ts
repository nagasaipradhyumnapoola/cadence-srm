import { NextResponse } from "next/server";
import { runEventDiscovery } from "@/lib/event-discovery";
import { createRequestSupabase } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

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

  const [evRes, srcRes, runRes] = await Promise.all([
    query,
    supabase.from("event_sources").select("*").order("scope", { ascending: false }),
    supabase
      .from("agent_runs")
      .select("id,status,steps,output,started_at,finished_at")
      .eq("agent_name", "event_discovery")
      .order("started_at", { ascending: false })
      .limit(5),
  ]);

  return NextResponse.json({
    events: evRes.data ?? [],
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
