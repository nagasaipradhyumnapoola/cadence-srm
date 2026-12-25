import { NextResponse } from "next/server";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import fs from "node:fs";
import path from "node:path";
import { createRequestSupabase } from "@/lib/supabase/server";
import { applyAcademiaSnapshot, type AcademiaSnapshotPayload } from "@/lib/academia-import";

export const dynamic = "force-dynamic";

const execFileAsync = promisify(execFile);
const BRIDGE_PATH = path.resolve(process.cwd(), "..", "..", "scripts", "academia_sync_bridge.py");
const LOCAL_SCRAPER_DB = "D:\\SRM ADM DATA\\data\\student-1\\academia.sqlite3";

export async function GET() {
  const available = !process.env.VERCEL && fs.existsSync(LOCAL_SCRAPER_DB) && fs.existsSync(BRIDGE_PATH);
  return NextResponse.json({
    local_bridge_available: available,
    hint: available
      ? "Local D:\\SRM ADM DATA verified snapshot detected — click Auto-Fill to pull profile, courses, marks, exams & course status."
      : "Running on cloud host or local scraper DB not present. Upload academia_snapshot.json exported from scripts/academia_sync_bridge.py.",
  });
}

export async function POST(req: Request) {
  if (process.env.VERCEL) {
    return NextResponse.json(
      { error: "Local Academia bridge only runs on localhost. Upload academia_snapshot.json instead." },
      { status: 400 }
    );
  }
  const supabase = await createRequestSupabase(req);
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) {
    return NextResponse.json({ error: "Sign in first to sync your Academia profile." }, { status: 401 });
  }
  if (!fs.existsSync(LOCAL_SCRAPER_DB) || !fs.existsSync(BRIDGE_PATH)) {
    return NextResponse.json(
      { error: "Local D:\\SRM ADM DATA database not found. Upload academia_snapshot.json instead." },
      { status: 404 }
    );
  }

  try {
    const { stdout } = await execFileAsync("python", [BRIDGE_PATH, "--account", "student-1", "--stdout"], {
      timeout: 30000,
      maxBuffer: 4 * 1024 * 1024,
    });
    const payload = JSON.parse(stdout) as AcademiaSnapshotPayload;
    const result = await applyAcademiaSnapshot(supabase, auth.user.id, payload);
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Local Academia sync failed" },
      { status: 500 }
    );
  }
}
