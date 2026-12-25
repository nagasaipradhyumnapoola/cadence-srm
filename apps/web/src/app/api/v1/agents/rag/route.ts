import { NextResponse } from "next/server";
import {
  AssistantQuerySchema,
  getCalendarDay,
  getNextClassDay,
  getSemesterStartDates,
  getTodayIsoIST,
} from "@cadence/shared";
import { createRequestSupabase } from "@/lib/supabase/server";
import { callLlmWithTools, type ToolDef } from "@/lib/ai/client";
import { fetchCoursePapers, searchIndexedPyqCourses } from "@/lib/ai/pyq-client";
import helperRaw from "@/data/srm_helper_catalog.json";

export const dynamic = "force-dynamic";

interface SourceRef {
  title: string;
  url: string | null;
  type: string;
  verified_at: string;
}

export async function POST(req: Request) {
  const raw = await req.json().catch(() => null);
  const parsed = AssistantQuerySchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: "Enter a message between 1 and 2000 characters." }, { status: 400 });
  }

  const question = parsed.data.message.trim();
  const supabase = await createRequestSupabase(req);
  const { data: auth } = await supabase.auth.getUser();
  const uid = auth.user?.id ?? null;

  const todayIso = getTodayIsoIST();
  const tomorrowIso = getTodayIsoIST(new Date(Date.now() + 86400000));

  const sources: SourceRef[] = [];

  // 1. Always run hybrid FTS + pgvector RRF search in Postgres first
  const { data: hybridRows } = await supabase.rpc("search_knowledge_hybrid_text", {
    p_query: question,
    p_match_count: 6,
    p_owner_id: uid,
  });

  const ragHits = (hybridRows ?? []) as Array<{
    source_type: string;
    title: string;
    content: string;
    source_url: string | null;
    verified_at: string;
    score: number;
  }>;
  for (const h of ragHits) {
    sources.push({
      title: h.title,
      url: h.source_url,
      type: h.source_type,
      verified_at: h.verified_at,
    });
  }

  // 2. Define typed grounded tools for FreeLLM structured tool calling
  const tools: ToolDef[] = [
    {
      type: "function",
      function: {
        name: "get_day_order",
        description: "Exact SRMIST KTR day order, holiday status, and event milestone for an ISO date (YYYY-MM-DD).",
        parameters: {
          type: "object",
          properties: { date: { type: "string", description: "ISO date YYYY-MM-DD" } },
          required: ["date"],
        },
      },
    },
    {
      type: "function",
      function: {
        name: "get_semester_milestones",
        description: "Get exact verified semester commencement, enrolment day, and last working day dates for 2026-27.",
        parameters: { type: "object", properties: {} },
      },
    },
    {
      type: "function",
      function: {
        name: "get_upcoming_events",
        description: "Fetch verified upcoming SRM KTR internal and Chennai external hackathons, workshops & conferences.",
        parameters: {
          type: "object",
          properties: { scope: { type: "string", enum: ["all", "internal", "external"] } },
        },
      },
    },
    {
      type: "function",
      function: {
        name: "get_my_academic_snapshot",
        description: "Fetch the signed-in student's exact enrolled courses, attendance, marks, exams, and meetings.",
        parameters: { type: "object", properties: {} },
      },
    },
    {
      type: "function",
      function: {
        name: "lookup_srm_pyqs",
        description: "Search all 5,745 indexed SRM PYQ courses by course code or subject name and fetch available papers.",
        parameters: {
          type: "object",
          properties: {
            course_code: { type: "string", description: "Course code or subject keyword" },
          },
          required: ["course_code"],
        },
      },
    },
    {
      type: "function",
      function: {
        name: "lookup_helper_resources",
        description: "Search curated semester-wise SRM notes, PYQ folders, and exam strategies (Semesters 1-8) stored inside Cadence.",
        parameters: {
          type: "object",
          properties: {
            query: { type: "string" },
            semester: { type: "number" },
          },
        },
      },
    },
  ];

  const toolHandlers: Record<string, (args: Record<string, unknown>) => Promise<unknown>> = {
    get_day_order: async (args) => {
      const dateStr = String(args.date || todayIso).slice(0, 10);
      const { data } = await supabase
        .from("academic_calendar_days")
        .select("date,weekday,term,day_order,status,event_title,source_url,verified_at")
        .eq("date", dateStr)
        .maybeSingle();
      const row = data ?? getCalendarDay(dateStr);
      if (data?.source_url) {
        sources.push({ title: `SRM Planner (${data.date})`, url: data.source_url, type: "sql_calendar", verified_at: data.verified_at });
      }
      return { queried_date: dateStr, result: row ?? { status: "outside_verified_calendar" }, next_class_day: getNextClassDay(dateStr) };
    },
    get_semester_milestones: async () => {
      const list = getSemesterStartDates();
      return { milestones: list };
    },
    get_upcoming_events: async (args) => {
      let q = supabase
        .from("discovered_events")
        .select("title,organizer,scope,category,starts_at,venue,fee,source_url,last_verified_at")
        .eq("verified", true)
        .gte("starts_at", `${todayIso}T00:00:00+05:30`)
        .order("starts_at", { ascending: true })
        .limit(8);
      if (args.scope === "internal" || args.scope === "external") q = q.eq("scope", args.scope);
      const { data } = await q;
      for (const e of data ?? []) {
        sources.push({ title: e.title, url: e.source_url, type: "discovered_event", verified_at: e.last_verified_at });
      }
      return { events: data ?? [] };
    },
    get_my_academic_snapshot: async () => {
      if (!uid) return { signed_in: false, note: "Sign in to access private enrollments, attendance, marks, and meetings." };
      const [enr, rec, mtgs] = await Promise.all([
        supabase.from("student_enrollments").select("course_code,course_title,slot_label,room,term").eq("user_id", uid).eq("is_active", true),
        supabase.from("student_academic_records").select("record_type,course_code,title,metric_value,metric_max,percentage,exam_date,verified_at").eq("user_id", uid),
        supabase.from("meetings").select("title,starts_at,ends_at,status").eq("host_id", uid).gte("ends_at", new Date().toISOString()).order("starts_at", { ascending: true }).limit(5),
      ]);
      return {
        signed_in: true,
        enrollments: enr.data ?? [],
        academic_records: rec.data ?? [],
        upcoming_meetings: mtgs.data ?? [],
      };
    },
    lookup_srm_pyqs: async (args) => {
      const q = String(args.course_code || "").trim();
      const idx = searchIndexedPyqCourses({ query: q, limit: 5 });
      const targetCode = idx.data[0]?.course_code ?? q.toUpperCase();
      const res = await fetchCoursePapers(targetCode);
      return {
        query: q,
        matched_courses: idx.data,
        course_code: targetCode,
        paper_count: res.papers.length,
        papers: res.papers.slice(0, 6).map((p) => ({
          title: p.title,
          exam_type: p.exam_type,
          year: p.year,
          files_count: p.files?.length ?? 0,
        })),
        error: res.error ?? null,
      };
    },
    lookup_helper_resources: async (args) => {
      const q = String(args.query || "").toLowerCase();
      const sem = typeof args.semester === "number" ? args.semester : null;
      const catalog = helperRaw as unknown as {
        semesters: Array<{ semester: number; subjects: Array<{ name: string; pyqs: Array<{ label: string }>; notes: Array<{ label: string }>; strategies: string[] }> }>;
      };
      const matches: Array<{ semester: number; subject: string; pyqs_count: number; notes_count: number; strategies: string[] }> = [];
      for (const s of catalog.semesters) {
        if (sem && s.semester !== sem) continue;
        for (const sub of s.subjects) {
          if (!q || sub.name.toLowerCase().includes(q)) {
            matches.push({
              semester: s.semester,
              subject: sub.name,
              pyqs_count: sub.pyqs.length,
              notes_count: sub.notes.length,
              strategies: sub.strategies.slice(0, 3),
            });
          }
        }
      }
      return { matches: matches.slice(0, 10) };
    },
  };

  // Pre-seed exact calendar context for today & tomorrow so even single-shot fallback is accurate
  const todayCal = getCalendarDay(todayIso);
  const tomorrowCal = getCalendarDay(tomorrowIso);
  const nextClass = getNextClassDay(todayIso);

  const llm = await callLlmWithTools({
    messages: [
      {
        role: "system",
        content: `You are Pip, the live SRM RAG Assistant inside Cadence for SRMIST Kattankulathur B.Tech students.
Today (IST): ${todayIso} (${todayCal?.weekday ?? ""}) — status: ${todayCal?.status ?? "unknown"}, day order: ${todayCal?.day_order ?? "None"}, event: ${todayCal?.event_title ?? "None"}.
Tomorrow (IST): ${tomorrowIso} — status: ${tomorrowCal?.status ?? "unknown"}, day order: ${tomorrowCal?.day_order ?? "None"}.
Next teaching day: ${nextClass?.date ?? "unknown"} (Day Order ${nextClass?.day_order ?? "None"}).
Rules:
1. Prefer exact SQL tool calls (get_day_order, get_semester_milestones, get_upcoming_events, get_my_academic_snapshot, lookup_srm_pyqs, lookup_helper_resources) for authoritative numbers, notes, PYQs, and dates.
2. NEVER invent marks, attendance, exam dates, or institutional announcements. If missing, say clearly that the record is unverified/not connected.
3. Keep answers friendly, concise, formatted cleanly with short bullets where helpful.
4. Hybrid RAG context (pgvector + FTS):\n${ragHits.map((h) => `- [${h.source_type}] ${h.title}: ${h.content}`).join("\n")}`,
      },
      { role: "user", content: question },
    ],
    tools,
    toolHandlers,
    maxToolRounds: 3,
    maxTokens: 550,
  });

  // Deterministic grounded fallback when FreeLLM server isn't reachable (e.g. cloud Vercel before tunnel setup)
  let answer = llm.content;
  let usedFallback = false;
  if (!llm.ok || !answer) {
    usedFallback = true;
    const ql = question.toLowerCase();
    if (/tomorrow|day order/.test(ql)) {
      answer = `Today (**${todayIso}**, ${todayCal?.weekday}) is **${todayCal?.event_title || todayCal?.status}** (Day Order: ${todayCal?.day_order ?? "None"}).\nTomorrow (**${tomorrowIso}**, ${tomorrowCal?.weekday}) has Day Order **${tomorrowCal?.day_order ?? "None"}** (${tomorrowCal?.status}).\nNext scheduled teaching day: **${nextClass?.date}** (**Day Order ${nextClass?.day_order}**).`;
    } else if (/semester|start|commence|enrol|even/.test(ql)) {
      const ms = getSemesterStartDates();
      answer =
        "Verified 2026–27 B.Tech KTR milestones:\n" +
        ms.map((m) => `- **${m.date}** (${m.weekday}): ${m.event_title}`).join("\n");
    } else if (/hackathon|event|workshop|chennai/.test(ql)) {
      const evData = (await toolHandlers.get_upcoming_events({ scope: "all" })) as {
        events: Array<{ title: string; organizer: string; starts_at: string; venue: string }>;
      };
      answer =
        evData.events.length > 0
          ? "Upcoming verified SRM KTR & Chennai events:\n" +
            evData.events.slice(0, 6).map((e) => `- **${e.title}** (${e.organizer}) — ${e.starts_at?.slice(0, 10) ?? "TBA"} at ${e.venue ?? "TBA"}`).join("\n")
          : "No upcoming verified events found in the database right now.";
    } else if (/pyq|paper|note|study|calculus|chemistry|physics|programming|os|dbms|dsa|semester\s*\d/.test(ql)) {
      const helperData = (await toolHandlers.lookup_helper_resources({ query: question.replace(/find|notes|and|pyqs|pyq|for|me|show|papers|study/gi, " ").trim() })) as {
        matches: Array<{ semester: number; subject: string; pyqs_count: number; notes_count: number; strategies: string[] }>;
      };
      if (helperData.matches.length > 0) {
        answer =
          "Here's what I found inside Cadence's Study Hub:\n" +
          helperData.matches
            .slice(0, 5)
            .map((m) => `- **${m.subject}** (Sem ${m.semester}) — ${m.pyqs_count} past papers, ${m.notes_count} note packs`)
            .join("\n") +
          "\nOpen **Academics → Study Hub** to read everything right inside Cadence.";
      } else if (ragHits.length > 0) {
        answer =
          "Here are the most relevant study records in Cadence:\n" +
          ragHits.slice(0, 4).map((h) => `- **${h.title}**: ${h.content}`).join("\n");
      } else {
        answer = "Open **Academics → Study Hub** or **PYQ Library** to browse all 5,745 indexed courses and semester notes inside Cadence.";
      }
    } else if (ragHits.length > 0) {
      answer =
        "Here are the most relevant verified records from Cadence's knowledge base:\n" +
        ragHits.slice(0, 4).map((h) => `- **${h.title}**: ${h.content}`).join("\n");
    } else {
      answer = `I couldn't find an exact match for "${question}" yet. Try browsing **Academics** or **Discover** for live schedules, events, notes, and papers.`;
    }
  }

  // Deduplicate source citations
  const uniqSources: SourceRef[] = [];
  const seenKeys = new Set<string>();
  for (const s of sources) {
    const k = `${s.title}|${s.url ?? ""}`;
    if (seenKeys.has(k)) continue;
    seenKeys.add(k);
    uniqSources.push(s);
  }

  // Persist thread & messages when signed in
  let threadId = parsed.data.thread_id ?? null;
  if (uid) {
    if (!threadId) {
      const { data: th } = await supabase
        .from("assistant_threads")
        .insert({ user_id: uid, title: question.slice(0, 60) })
        .select("id")
        .maybeSingle();
      threadId = th?.id ?? null;
    }
    if (threadId) {
      await supabase.from("assistant_messages").insert([
        { thread_id: threadId, user_id: uid, role: "user", content: question, agent_kind: "srm_rag" },
        {
          thread_id: threadId,
          user_id: uid,
          role: "assistant",
          content: answer,
          sources: uniqSources.slice(0, 6),
          tool_calls: llm.toolTrace,
          agent_kind: "srm_rag",
        },
      ]);
    }
    await supabase.from("agent_runs").insert({
      agent_name: "srm_rag",
      user_id: uid,
      status: "completed",
      steps: [
        { label: "Hybrid FTS + pgvector search", status: "done", detail: `Retrieved ${ragHits.length} chunks.` },
        {
          label: "LLM structured reasoning",
          status: usedFallback ? "warn" : "done",
          detail: usedFallback ? "Used grounded SQL/RAG fallback (LLM offline)." : `Model: ${llm.model} · ${llm.toolTrace.length} tool call(s).`,
        },
      ],
      input: { question },
      output: { sources_count: uniqSources.length, used_fallback: usedFallback },
      tokens_used: llm.tokensUsed,
      finished_at: new Date().toISOString(),
    });
  }

  return NextResponse.json({
    ok: true,
    thread_id: threadId,
    answer,
    sources: uniqSources.slice(0, 6),
    tool_calls: llm.toolTrace,
    model: llm.model ?? null,
    used_fallback: usedFallback,
  });
}
