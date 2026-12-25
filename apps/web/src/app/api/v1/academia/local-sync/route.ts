import { NextResponse } from "next/server";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import fs from "node:fs";
import path from "node:path";
import { createRequestSupabase } from "@/lib/supabase/server";
import { applyAcademiaSnapshot, type AcademiaSnapshotPayload } from "@/lib/academia-import";
import { isLocalPortalOwner, LOCAL_SYNC_DISABLED } from "@/lib/local-owner";

export const dynamic = "force-dynamic";

const execFileAsync = promisify(execFile);
const BRIDGE_PATH = path.resolve(process.cwd(), "..", "..", "scripts", "academia_sync_bridge.py");
const LOCAL_SCRAPER_DB = "D:\\SRM ADM DATA\\data\\student-1\\academia.sqlite3";

export async function GET(req: Request) {
  const supabase = await createRequestSupabase(req);
  const { data: auth } = await supabase.auth.getUser();
  return NextResponse.json({
    local_bridge_available:
      isLocalPortalOwner(auth.user) && fs.existsSync(LOCAL_SCRAPER_DB) && fs.existsSync(BRIDGE_PATH),
  });
}

export async function POST(req: Request) {
  const supabase = await createRequestSupabase(req);
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) {
    return NextResponse.json({ error: "Sign in first to sync your Academia profile." }, { status: 401 });
  }
  // The local database holds one student's records. Never import it into anyone else's account.
  if (!isLocalPortalOwner(auth.user)) {
    return NextResponse.json({ error: LOCAL_SYNC_DISABLED }, { status: 403 });
  }
  if (!fs.existsSync(LOCAL_SCRAPER_DB) || !fs.existsSync(BRIDGE_PATH)) {
    return NextResponse.json({ error: "Local Academia database not found on this PC." }, { status: 404 });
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
