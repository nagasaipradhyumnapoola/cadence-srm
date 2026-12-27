import { NextResponse } from "next/server";
import fs from "node:fs";
import path from "node:path";
import { createRequestSupabase } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/** Older versions could save an SRM login. Cadence no longer does, so one can only be seen and deleted here. */
const SESSION_FILE = path.resolve(process.cwd(), "..", "..", ".portal_session.enc");
const STATUS_FILE = path.resolve(process.cwd(), "..", "..", ".portal_session.status.json");

export async function GET(req: Request) {
  const supabase = await createRequestSupabase(req);
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ signed_in: false, sessions: [] });
  const [{ data: sessions }, { data: connection }] = await Promise.all([
    supabase.rpc("get_my_portal_sessions"),
    supabase.from("academia_connections").select("sync_status,last_sync_at,needs_user_action").eq("user_id", auth.user.id).maybeSingle(),
  ]);
  return NextResponse.json({ signed_in: true, sessions: sessions ?? [], connection: connection ?? null });
}

export async function DELETE(req: Request) {
  const supabase = await createRequestSupabase(req);
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  // Remove this account's local vault, and leave any other account's vault alone.
  if (!process.env.VERCEL && fs.existsSync(SESSION_FILE)) {
    try {
      const envelope = JSON.parse(fs.readFileSync(SESSION_FILE, "utf8")) as { user_id?: string };
      if (envelope.user_id === auth.user.id) {
        fs.rmSync(SESSION_FILE, { force: true });
        fs.rmSync(STATUS_FILE, { force: true });
      }
    } catch (err) {
      console.error("Could not clear the local portal vault", err);
      return NextResponse.json({ error: "Saved portal login could not be removed from this PC." }, { status: 500 });
    }
  }

  const { error } = await supabase.rpc("clear_my_portal_sessions");
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ ok: true, cleared: true, message: "Saved portal login removed." });
}
