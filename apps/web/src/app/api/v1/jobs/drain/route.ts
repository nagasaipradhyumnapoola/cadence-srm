import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { runEventDiscovery } from "@/lib/event-discovery";
import { createAdminSupabaseIfConfigured } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_JOBS = 5;
const STUCK_AFTER_MS = 10 * 60 * 1000;

interface Job {
  id: number;
  job_type: string;
  attempts: number;
  max_attempts: number;
}

const HANDLERS: Record<string, (admin: SupabaseClient) => Promise<unknown>> = {
  event_discovery_daily: (admin) => runEventDiscovery({ reader: admin, writer: admin, userId: null }),
};

/** Vercel Cron sends "Authorization: Bearer <CRON_SECRET>". No other header is trusted. */
function isAuthorized(req: Request, secret: string): boolean {
  const given =
    req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? req.headers.get("x-cron-secret") ?? "";
  const digest = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(digest(given), digest(secret));
}

async function drain(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return NextResponse.json({ error: "Background jobs are off: CRON_SECRET is not set." }, { status: 503 });
  }
  if (!isAuthorized(req, secret)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const admin = createAdminSupabaseIfConfigured();
  if (!admin) {
    return NextResponse.json({ error: "Background jobs are off: SUPABASE_SERVICE_ROLE_KEY is not set." }, { status: 503 });
  }

  // A worker that died mid-job leaves it "processing" forever, so hand it back.
  const { error: requeueError } = await admin
    .from("job_queue")
    .update({ status: "pending", worker_id: null, updated_at: new Date().toISOString() })
    .eq("status", "processing")
    .lt("updated_at", new Date(Date.now() - STUCK_AFTER_MS).toISOString());
  if (requeueError) return NextResponse.json({ error: requeueError.message }, { status: 500 });

  const workerId = `drain-${crypto.randomUUID()}`;
  const jobs: Array<{ id: number; job_type: string; status: string; error?: string }> = [];

  for (let i = 0; i < MAX_JOBS; i++) {
    const { data, error } = await admin.rpc("claim_job", { p_worker_id: workerId });
    if (error) return NextResponse.json({ error: error.message, jobs }, { status: 500 });
    const job = (data as Job[] | null)?.[0];
    if (!job) break;

    let status = "completed";
    let failure: string | null = null;
    let runAfter: string | undefined;
    try {
      const handler = HANDLERS[job.job_type];
      if (!handler) {
        status = "dead_letter";
        failure = `No worker for job type ${job.job_type}`;
      } else {
        await handler(admin);
      }
    } catch (err) {
      failure = err instanceof Error ? err.message : "Job failed";
      const lastTry = job.attempts >= job.max_attempts;
      status = lastTry ? "dead_letter" : "pending";
      if (!lastTry) runAfter = new Date(Date.now() + 5 * 60 * 1000 * 2 ** job.attempts).toISOString();
    }

    const { error: saveError } = await admin
      .from("job_queue")
      .update({
        status,
        last_error: failure?.slice(0, 500) ?? null,
        updated_at: new Date().toISOString(),
        ...(runAfter ? { run_after: runAfter } : {}),
      })
      .eq("id", job.id)
      .eq("worker_id", workerId);
    if (saveError) return NextResponse.json({ error: saveError.message, jobs }, { status: 500 });
    jobs.push({ id: job.id, job_type: job.job_type, status, ...(failure ? { error: failure } : {}) });
  }

  return NextResponse.json({ ok: true, processed: jobs.length, jobs });
}

export { drain as GET, drain as POST };
