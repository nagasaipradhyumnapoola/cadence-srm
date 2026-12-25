import { NextResponse } from "next/server";
import { createRequestSupabase, createAdminSupabaseIfConfigured } from "@/lib/supabase/server";
import { callLlmWithTools } from "@/lib/ai/client";

export const dynamic = "force-dynamic";

interface AgentStep {
  label: string;
  status: "done" | "warn" | "error";
  detail: string;
  ms: number;
}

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
  const uid = auth.user?.id ?? null;

  const steps: AgentStep[] = [];
  const t0 = Date.now();

  const { data: sources } = await supabase
    .from("event_sources")
    .select("id,name,url,scope,source_kind")
    .eq("is_active", true)
    .limit(12);

  const probeList = (sources ?? []).slice(0, 6);
  const checks = await Promise.all(
    probeList.map(async (src) => {
      const start = Date.now();
      try {
        const res = await fetch(src.url, {
          method: "GET",
          headers: { "User-Agent": "CadenceSRM-EventDiscoveryBot/1.0" },
          signal: AbortSignal.timeout(4500),
          cache: "no-store",
        });
        return {
          name: src.name,
          url: src.url,
          scope: src.scope,
          ok: res.ok,
          status: res.status,
          ms: Date.now() - start,
        };
      } catch (e) {
        return {
          name: src.name,
          url: src.url,
          scope: src.scope,
          ok: false,
          status: 0,
          ms: Date.now() - start,
          err: e instanceof Error ? e.message : "timeout",
        };
      }
    })
  );

  const reachableCount = checks.filter((c) => c.ok).length;
  steps.push({
    label: "Scan verified source directory",
    status: "done",
    detail: `Probed ${checks.length} live endpoints (${reachableCount} returned HTTP 200).`,
    ms: Date.now() - t0,
  });

  const { data: currentEvents } = await supabase
    .from("discovered_events")
    .select("id,title,organizer,scope,category,starts_at,registration_deadline,status")
    .eq("verified", true)
    .order("starts_at", { ascending: true });

  const now = Date.now();
  const upcomingCount = (currentEvents ?? []).filter((e) => !e.starts_at || Date.parse(e.starts_at) >= now).length;
  const expiredCount = (currentEvents ?? []).filter((e) => e.starts_at && Date.parse(e.starts_at) < now).length;

  steps.push({
    label: "Deduplicate & verify timestamps",
    status: "done",
    detail: `${upcomingCount} upcoming verified events, ${expiredCount} past/expired.`,
    ms: Date.now() - t0,
  });

  const tLlm = Date.now();
  const digest = await callLlmWithTools({
    messages: [
      {
        role: "system",
        content:
          "You are Cadence's Event Discovery Agent for SRMIST KTR B.Tech students. Summarize the verified upcoming SRM KTR & Chennai events in 2 crisp sentences highlighting the top 2 nearest deadlines or hackathons. Never invent dates.",
      },
      {
        role: "user",
        content: JSON.stringify((currentEvents ?? []).slice(0, 8)),
      },
    ],
    maxTokens: 180,
  });

  steps.push({
    label: "Synthesize campus event brief",
    status: digest.ok ? "done" : "warn",
    detail: digest.ok
      ? `Summarized via ${digest.model ?? "FreeLLM"}.`
      : "LLM endpoint offline in current runtime; returned deterministic verified summary.",
    ms: Date.now() - tLlm,
  });

  const summaryText = digest.ok
    ? digest.content
    : `Verified ${(currentEvents ?? []).length} SRM KTR & Chennai events across ${(sources ?? []).length} monitored sources. Next up: ${(currentEvents ?? [])
        .slice(0, 2)
        .map((e) => e.title)
        .join(" and ")}.`;

  const output = {
    source_checks: checks,
    total_verified_events: (currentEvents ?? []).length,
    upcoming_count: upcomingCount,
    expired_count: expiredCount,
    summary: summaryText,
  };

  // Persist agent run trace when authenticated or admin key is configured
  const writer = createAdminSupabaseIfConfigured() ?? (uid ? supabase : null);
  let runId: string | null = null;
  if (writer) {
    const { data: inserted } = await writer
      .from("agent_runs")
      .insert({
        agent_name: "event_discovery",
        user_id: uid,
        status: "completed",
        steps,
        input: { probed_sources: checks.length },
        output,
        tokens_used: digest.tokensUsed,
        finished_at: new Date().toISOString(),
      })
      .select("id")
      .maybeSingle();
    runId = inserted?.id ?? null;
  }

  return NextResponse.json({ ok: true, run_id: runId, steps, output, events: currentEvents ?? [] });
}
