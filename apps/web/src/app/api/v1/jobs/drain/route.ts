import { NextResponse } from "next/server";
import { createAdminSupabaseIfConfigured, createAnonSupabase } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  return handleDrain(req);
}

export async function POST(req: Request) {
  return handleDrain(req);
}

async function handleDrain(req: Request) {
  const secret = process.env.CRON_SECRET;
  const authHeader = req.headers.get("authorization") || req.headers.get("x-cron-secret") || "";
  if (secret && !authHeader.includes(secret) && req.headers.get("x-vercel-cron") !== "1") {
    return NextResponse.json({ error: "Unauthorized cron trigger" }, { status: 401 });
  }

  const supabase = createAdminSupabaseIfConfigured() ?? createAnonSupabase();
  const { data: pendingJobs, error } = await supabase
    .from("job_queue")
    .select("*")
    .eq("status", "pending")
    .order("run_after", { ascending: true })
    .limit(5);

  if (error) {
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  }

  const processed: Array<{ id: number; job_type: string; status: string }> = [];
  for (const job of pendingJobs ?? []) {
    processed.push({ id: job.id, job_type: job.job_type, status: "checked" });
  }

  return NextResponse.json({
    ok: true,
    checked_at: new Date().toISOString(),
    pending_count: processed.length,
    jobs: processed,
    note: createAdminSupabaseIfConfigured()
      ? "Service role active — queue ready for automated mutations."
      : "Set SUPABASE_SERVICE_ROLE_KEY in Vercel env for privileged autonomous queue execution.",
  });
}
