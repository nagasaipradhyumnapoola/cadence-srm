import { NextResponse } from "next/server";
import { computeDailySlots, getTodayIsoIST, type AvailabilityRuleInput } from "@cadence/shared";
import { createRequestSupabase } from "@/lib/supabase/server";
import { callLlmWithTools } from "@/lib/ai/client";
import { analyzePaperCoverage, fetchCoursePapers } from "@/lib/ai/pyq-client";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const supabase = await createRequestSupabase(req);
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) {
    return NextResponse.json({ error: "Sign in to run Academic Intelligence on your profile." }, { status: 401 });
  }
  const uid = auth.user.id;
  const steps: Array<{ label: string; status: "done" | "warn"; detail: string }> = [];

  const [profRes, enrRes, recRes, rulesRes, mtgRes, peRes] = await Promise.all([
    supabase.from("profiles").select("batch,semester,department,specialization").eq("id", uid).maybeSingle(),
    supabase.from("student_enrollments").select("course_code,course_title,slot_label,term").eq("user_id", uid).eq("is_active", true),
    supabase.from("student_academic_records").select("record_type,course_code,title,metric_value,metric_max,percentage").eq("user_id", uid),
    supabase.from("availability_rules").select("day_of_week,start_time,end_time,rule_kind").eq("user_id", uid).eq("is_active", true),
    supabase
      .from("meetings")
      .select("starts_at,ends_at,title")
      .eq("host_id", uid)
      .in("status", ["pending", "confirmed"])
      .gte("ends_at", new Date().toISOString()),
    supabase
      .from("personal_events")
      .select("starts_at,ends_at,title")
      .eq("user_id", uid)
      .eq("is_protected", true)
      .gte("ends_at", new Date().toISOString()),
  ]);

  const enrollments = enrRes.data ?? [];
  const records = recRes.data ?? [];
  const lowAttendance = records.filter((r) => r.record_type === "attendance" && typeof r.percentage === "number" && r.percentage < 80);
  const lowMarks = records.filter(
    (r) =>
      r.record_type === "marks" &&
      typeof r.metric_value === "number" &&
      typeof r.metric_max === "number" &&
      r.metric_max > 0 &&
      r.metric_value / r.metric_max < 0.7
  );

  steps.push({
    label: "Audit enrollments, attendance & marks",
    status: "done",
    detail: `${enrollments.length} active courses, ${lowAttendance.length} attendance watch items, ${lowMarks.length} marks focus items.`,
  });

  // Check PYQ API for top focus course (real live lookup)
  const focusCourse = lowMarks[0]?.course_code || lowAttendance[0]?.course_code || enrollments[0]?.course_code || null;
  let pyqAnalysis = null;
  if (focusCourse) {
    const pyq = await fetchCoursePapers(focusCourse);
    pyqAnalysis = analyzePaperCoverage(pyq.papers);
    steps.push({
      label: `Analyze PYQ coverage for ${focusCourse}`,
      status: pyq.error ? "warn" : "done",
      detail: pyq.error ? pyq.error : `Retrieved ${pyq.papers.length} paper metadata records from SRM PYQ API.`,
    });
  } else {
    steps.push({
      label: "Analyze PYQ coverage",
      status: "warn",
      detail: "No courses enrolled yet. Add courses or import an Academia snapshot to unlock targeted PYQ analysis.",
    });
  }

  // Find next confirmed free 60-min study slot over next 5 days
  const todayIso = getTodayIsoIST();
  const baseDate = new Date(`${todayIso}T00:00:00+05:30`);
  const freeStudySlots: Array<{ date: string; starts_at: string; ends_at: string; local_start: string }> = [];

  for (let offset = 1; offset <= 5 && freeStudySlots.length < 3; offset++) {
    const iso = getTodayIsoIST(new Date(baseDate.getTime() + offset * 86400000));
    const computed = computeDailySlots({
      dateIso: iso,
      durationMinutes: 60,
      stepMinutes: 60,
      batch: profRes.data?.batch ?? null,
      enrollments: enrollments.map((e) => ({
        course_code: e.course_code,
        course_title: e.course_title,
        slot_label: e.slot_label,
        term: e.term,
      })),
      rules: (rulesRes.data ?? []).map((r) => ({
        day_of_week: r.day_of_week,
        start_time: String(r.start_time),
        end_time: String(r.end_time),
        rule_kind: r.rule_kind,
      })) as AvailabilityRuleInput[],
      busyBlocks: [
        ...(mtgRes.data ?? []).map((m) => ({ starts_at: m.starts_at, ends_at: m.ends_at, reason: "meeting" as const, label: m.title })),
        ...(peRes.data ?? []).map((p) => ({ starts_at: p.starts_at, ends_at: p.ends_at, reason: "protected_study" as const, label: p.title })),
      ],
    });
    const best = computed.slots.find((s) => s.status === "free" && s.local_start >= "17:00") ?? computed.slots.find((s) => s.status === "free");
    if (best) {
      freeStudySlots.push({ date: iso, starts_at: best.starts_at, ends_at: best.ends_at, local_start: best.local_start });
    }
  }

  steps.push({
    label: "Compute conflict-free study windows",
    status: "done",
    detail: `Found ${freeStudySlots.length} open 60-min study slot(s) over the next 5 days.`,
  });

  // Synthesize brief via FreeLLM (with deterministic grounded fallback)
  const llm = await callLlmWithTools({
    messages: [
      {
        role: "system",
        content:
          "You are Cadence's Academic Intelligence Agent for SRMIST KTR B.Tech students. Give a concise, supportive 3-bullet study plan grounded strictly in the provided JSON. Never invent marks, attendance percentages, or guaranteed exam questions.",
      },
      {
        role: "user",
        content: JSON.stringify({
          enrollments: enrollments.slice(0, 8),
          lowAttendance,
          lowMarks,
          focusCourse,
          pyqTopics: pyqAnalysis?.topics?.slice(0, 5) ?? [],
          freeStudySlots,
        }),
      },
    ],
    maxTokens: 280,
    private: true,
  });

  steps.push({
    label: "Generate study recommendation",
    status: llm.ok ? "done" : "warn",
    detail: llm.ok ? `Generated via ${llm.model ?? "FreeLLM"}.` : "LLM unreachable; generated deterministic evidence-based plan.",
  });

  const recommendation = llm.ok
    ? llm.content
    : focusCourse
      ? `Focus on **${focusCourse}** during your next free slot (${freeStudySlots[0]?.date ?? "upcoming evening"} ${freeStudySlots[0]?.local_start ?? ""} IST). ${
          lowAttendance.length ? `Keep an eye on ${lowAttendance.map((a) => `${a.course_code} (${a.percentage}%)`).join(", ")} to stay above the 75% safe threshold.` : "No attendance warnings recorded yet."
        } Review historical PYQs as coverage guidance (never a guarantee of future questions).`
      : "Import your Academia/eVarsity snapshot or add your enrolled courses and marks so I can tailor your weekly study schedule and analyze PYQ coverage.";

  const { data: run } = await supabase
    .from("agent_runs")
    .insert({
      agent_name: "academic_intelligence",
      user_id: uid,
      status: "completed",
      steps,
      input: { focusCourse },
      output: { recommendation, pyqAnalysis, freeStudySlots },
      tokens_used: llm.tokensUsed,
      finished_at: new Date().toISOString(),
    })
    .select("id")
    .maybeSingle();

  // Save proposed study plan items (user approves before adding to Calendar!)
  const createdPlans = [];
  if (focusCourse && freeStudySlots.length > 0) {
    const slot = freeStudySlots[0];
    const topic = pyqAnalysis?.topics?.[0]?.topic
      ? `Revise ${pyqAnalysis.topics[0].topic} & PYQ set`
      : `Core concepts & practice problems`;
    const { data: plan } = await supabase
      .from("study_plans")
      .insert({
        user_id: uid,
        course_code: focusCourse,
        recommended_topic: topic,
        reason: lowMarks.length
          ? "Prioritized based on internal marks below 70%."
          : lowAttendance.length
            ? "Prioritized to reinforce course with attendance watch."
            : "Scheduled proactively in your next open evening window.",
        duration_minutes: 60,
        proposed_starts_at: slot.starts_at,
        proposed_ends_at: slot.ends_at,
        status: "proposed",
        agent_run_id: run?.id ?? null,
      })
      .select("*")
      .maybeSingle();
    if (plan) createdPlans.push(plan);
  }

  return NextResponse.json({
    ok: true,
    run_id: run?.id ?? null,
    steps,
    recommendation,
    pyq_analysis: pyqAnalysis,
    proposed_plans: createdPlans,
    free_slots: freeStudySlots,
  });
}
