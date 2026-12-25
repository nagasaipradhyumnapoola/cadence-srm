import { NextResponse } from "next/server";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import fs from "node:fs";
import path from "node:path";
import { createRequestSupabase } from "@/lib/supabase/server";
import { applyAcademiaSnapshot, type AcademiaSnapshotPayload } from "@/lib/academia-import";

export const dynamic = "force-dynamic";

const execFileAsync = promisify(execFile);
const SCRAPER_VENV = "D:\\SRM ADM DATA\\.venv\\Scripts\\python.exe";
const WATCHER_SCRIPT = path.resolve(process.cwd(), "..", "..", "scripts", "live_portal_watcher.py");

export async function POST(req: Request) {
  const supabase = await createRequestSupabase(req);
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) {
    return NextResponse.json({ error: "Sign in first to run a live Academia & Student Portal sync." }, { status: 401 });
  }

  const body = (await req.json().catch(() => ({}))) as { interactive?: boolean };
  const interactive = Boolean(body?.interactive);

  // Cloud (Vercel) cannot run local headless Edge/DPAPI; enqueue immediate job for connected watcher/worker
  if (process.env.VERCEL || !fs.existsSync(SCRAPER_VENV) || !fs.existsSync(WATCHER_SCRIPT)) {
    await supabase
      .from("academia_connections")
      .update({ sync_status: "syncing", updated_at: new Date().toISOString() })
      .eq("user_id", auth.user.id);
    return NextResponse.json({
      ok: true,
      mode: "queued_remote",
      status: "queued",
      message:
        "Sync request recorded. Run Cadence's live portal watcher on your Windows PC to pull directly from Academia & Student Portal with instant Realtime updates across Web, APK & .exe.",
    });
  }

  const args = [WATCHER_SCRIPT, "--once", "--json"];
  if (interactive) args.push("--interactive");

  try {
    const { stdout } = await execFileAsync(SCRAPER_VENV, args, {
      timeout: interactive ? 180000 : 90000,
      maxBuffer: 6 * 1024 * 1024,
      env: { ...process.env, PYTHONIOENCODING: "utf-8" },
    });

    const result = JSON.parse(stdout.trim()) as {
      ok: boolean;
      status: string;
      message?: string;
      needs_user_action?: string | null;
      portal_states?: Record<string, { status: string; detail?: string }>;
      snapshot?: AcademiaSnapshotPayload;
      changed?: boolean;
      checked_at?: string;
    };

    if (result.needs_user_action) {
      await supabase.from("academia_connections").upsert(
        {
          user_id: auth.user.id,
          sync_status: result.needs_user_action === "captcha" ? "needs_reauth" : "error",
          needs_user_action: result.needs_user_action,
          sync_error: result.message ?? "Portal requires interactive sign-in / CAPTCHA completion.",
          last_checked_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id" }
      );
    }

    let importSummary = null;
    if (result.snapshot) {
      importSummary = await applyAcademiaSnapshot(supabase, auth.user.id, result.snapshot);
      await supabase
        .from("academia_connections")
        .update({
          last_checked_at: new Date().toISOString(),
          last_change_at: result.changed ? new Date().toISOString() : undefined,
          needs_user_action: result.needs_user_action ?? null,
          sync_error: result.ok ? null : result.message ?? null,
          sync_status: result.ok ? "synced" : "needs_reauth",
        })
        .eq("user_id", auth.user.id);
    }

    return NextResponse.json({
      ok: result.ok,
      status: result.status,
      message: result.message ?? null,
      changed: Boolean(result.changed),
      needs_user_action: result.needs_user_action ?? null,
      portal_states: result.portal_states ?? {},
      checked_at: result.checked_at ?? new Date().toISOString(),
      import: importSummary,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Live portal sync failed";
    await supabase
      .from("academia_connections")
      .update({
        sync_status: "error",
        sync_error: msg.slice(0, 300),
        last_checked_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("user_id", auth.user.id);
    return NextResponse.json({ ok: false, status: "error", error: msg }, { status: 500 });
  }
}
