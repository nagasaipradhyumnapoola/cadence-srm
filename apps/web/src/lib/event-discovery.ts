import type { SupabaseClient } from "@supabase/supabase-js";
import { getTodayIsoIST } from "@cadence/shared";
import { callLlmWithTools } from "@/lib/ai/client";
import { daysOnly, freshEvents, withFresh } from "@/lib/event-finder";

export interface AgentStep {
  label: string;
  status: "done" | "warn" | "error";
  detail: string;
  ms: number;
}

/** Searches the web for new events, checks which sources answer, and sums up what is coming. */
export async function runEventDiscovery(params: {
  reader: SupabaseClient;
  writer: SupabaseClient | null;
  userId: string | null;
}) {
  const { reader, writer, userId } = params;
  const steps: AgentStep[] = [];
  const t0 = Date.now();

  const { data: sources, error: sourcesError } = await reader
    .from("event_sources")
    .select("id,name,url,scope,source_kind")
    .eq("is_active", true)
    .limit(12);
  if (sourcesError) throw new Error(sourcesError.message);

  const looking = freshEvents(getTodayIsoIST());
  const checks = await Promise.all(
    (sources ?? []).slice(0, 6).map(async (src) => {
      const start = Date.now();
      const base = { name: src.name, url: src.url, scope: src.scope };
      try {
        const res = await fetch(src.url, {
          headers: { "User-Agent": "CadenceSRM-EventDiscoveryBot/1.0" },
          signal: AbortSignal.timeout(4500),
          cache: "no-store",
        });
        return { ...base, ok: res.ok, status: res.status, ms: Date.now() - start };
      } catch (e) {
        return { ...base, ok: false, status: 0, ms: Date.now() - start, err: e instanceof Error ? e.message : "timeout" };
      }
    })
  );
  const reachable = checks.filter((c) => c.ok).length;
  steps.push({
    label: "Check sources",
    status: reachable > 0 ? "done" : "warn",
    detail: `${reachable} of ${checks.length} sources answered.`,
    ms: Date.now() - t0,
  });

  const found = await looking;
  steps.push({
    label: "Search the web",
    status: found.length ? "done" : "warn",
    detail: found.length ? `${found.length} events found and checked against their pages.` : "The search is not answering right now.",
    ms: Date.now() - t0,
  });

  const { data: stored, error: eventsError } = await reader
    .from("discovered_events")
    .select("id,title,organizer,scope,category,starts_at,registration_deadline,status,source_url")
    .eq("verified", true)
    .order("starts_at", { ascending: true });
  if (eventsError) throw new Error(eventsError.message);

  const now = Date.now();
  const all = withFresh(stored ?? [], found);
  const upcoming = all.filter((e) => !e.starts_at || Date.parse(e.starts_at) >= now);
  steps.push({
    label: "Sort events",
    status: "done",
    detail: `${upcoming.length} upcoming, ${all.length - upcoming.length} past.`,
    ms: Date.now() - t0,
  });

  const tLlm = Date.now();
  const digest = await callLlmWithTools({
    messages: [
      {
        role: "system",
        content:
          "Summarize these upcoming events for SRMIST KTR B.Tech students in 2 short sentences, naming the 2 nearest. Use only the data given. Never invent dates.",
      },
      { role: "user", content: JSON.stringify(daysOnly(upcoming.slice(0, 8))) },
    ],
    maxTokens: 180,
  });
  steps.push({
    label: "Write summary",
    status: digest.ok ? "done" : "warn",
    detail: digest.ok ? "Summary ready." : "AI unavailable, so this is a plain summary.",
    ms: Date.now() - tLlm,
  });

  const nearest = upcoming.slice(0, 2).map((e) => e.title);
  const output = {
    source_checks: checks,
    total_verified_events: all.length,
    upcoming_count: upcoming.length,
    expired_count: all.length - upcoming.length,
    summary:
      digest.ok && digest.content
        ? digest.content
        : nearest.length > 0
          ? `${upcoming.length} upcoming events. Next: ${nearest.join(" and ")}.`
          : "No upcoming events right now.",
  };

  let runId: string | null = null;
  if (writer) {
    const { data, error } = await writer
      .from("agent_runs")
      .insert({
        agent_name: "event_discovery",
        user_id: userId,
        status: "completed",
        steps,
        input: { probed_sources: checks.length },
        output,
        tokens_used: digest.tokensUsed,
        finished_at: new Date().toISOString(),
      })
      .select("id")
      .maybeSingle();
    if (error) console.error("Could not save the event discovery run", error.message);
    runId = data?.id ?? null;
  }

  return { runId, steps, output, events: all };
}
