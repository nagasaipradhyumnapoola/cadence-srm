import { NextResponse } from "next/server";
import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { createRequestSupabase } from "@/lib/supabase/server";
import { encryptSecretJson, maskNetId } from "@/lib/portal-crypto";
import { isLocalPortalOwner, LOCAL_SYNC_DISABLED } from "@/lib/local-owner";

export const dynamic = "force-dynamic";

const SESSION_FILE = path.resolve(process.cwd(), "..", "..", ".portal_session.enc");
const STATUS_FILE = path.resolve(process.cwd(), "..", "..", ".portal_session.status.json");
const SCRAPER_VENV = "D:\\SRM ADM DATA\\.venv\\Scripts\\python.exe";
const WATCHER_SCRIPT = path.resolve(process.cwd(), "..", "..", "scripts", "live_portal_watcher.py");

const ConnectSchema = z.object({
  portal: z.enum(["academia", "evarsity", "both"]).default("both"),
  netid: z.string().trim().min(2).max(120),
  password: z.string().min(1).max(200),
  remember_until_logout: z.boolean().default(true),
  poll_interval_seconds: z.number().int().min(15).max(3600).default(30),
});

const PatchSchema = z.object({
  poll_interval_seconds: z.number().int().min(15).max(3600),
});

function readWatcherStatus() {
  if (process.env.VERCEL || !fs.existsSync(STATUS_FILE)) return null;
  try {
    return JSON.parse(fs.readFileSync(STATUS_FILE, "utf8")) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export async function GET(req: Request) {
  const supabase = await createRequestSupabase(req);
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) {
    return NextResponse.json({
      signed_in: false,
      sessions: [],
      local_watcher_supported: false,
      watcher: null,
    });
  }

  const isOwner = isLocalPortalOwner(auth.user);
  const [{ data: sessions }, { data: conn }] = await Promise.all([
    supabase.rpc("get_my_portal_sessions"),
    supabase
      .from("academia_connections")
      .select("sync_status,last_sync_at,last_checked_at,last_change_at,poll_interval_seconds,live_watch_enabled,needs_user_action,sync_error,alias")
      .eq("user_id", auth.user.id)
      .maybeSingle(),
  ]);

  return NextResponse.json({
    signed_in: true,
    sessions: sessions ?? [],
    connection: conn ?? null,
    local_watcher_supported: isOwner && fs.existsSync(SCRAPER_VENV) && fs.existsSync(WATCHER_SCRIPT),
    local_vault_present: isOwner && fs.existsSync(SESSION_FILE),
    watcher: isOwner ? readWatcherStatus() : null,
  });
}

export async function POST(req: Request) {
  const supabase = await createRequestSupabase(req);
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) {
    return NextResponse.json({ error: "Sign in to Cadence before connecting your SRM portal." }, { status: 401 });
  }

  // Cadence does not collect SRM passwords. Students sign in on SRM's own site instead.
  if (!isLocalPortalOwner(auth.user)) {
    return NextResponse.json({ error: LOCAL_SYNC_DISABLED }, { status: 403 });
  }

  const raw = await req.json().catch(() => null);
  const parsed = ConnectSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: "Enter your valid SRM NetID/email and password." }, { status: 400 });
  }

  const { portal, netid, password, remember_until_logout, poll_interval_seconds } = parsed.data;
  const masked = maskNetId(netid);

  try {
    const encryptedCreds = encryptSecretJson({
      netid,
      password,
      saved_at: new Date().toISOString(),
    });

    const targets: Array<"academia" | "evarsity"> = portal === "both" ? ["academia", "evarsity"] : [portal];
    for (const target of targets) {
      const { error } = await supabase.rpc("upsert_my_portal_session_encrypted", {
        p_portal: target,
        p_netid_masked: masked,
        p_encrypted_credentials: encryptedCreds,
        p_encrypted_cookies: null,
        p_remember_until_logout: remember_until_logout,
        p_poll_interval_seconds: poll_interval_seconds,
        p_session_status: "connected",
        p_last_error: null,
      });
      if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
      }
    }

    await supabase.from("academia_connections").upsert(
      {
        user_id: auth.user.id,
        portal: "academia+evarsity",
        alias: masked,
        sync_status: "syncing",
        poll_interval_seconds,
        live_watch_enabled: true,
        needs_user_action: null,
        sync_error: null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id" }
    );

    // On localhost, save AES-256-GCM encrypted session file for the live Python watcher daemon
    // (automatically deleted on Logout or Disconnect)
    if (!process.env.VERCEL) {
      const envelope = {
        user_id: auth.user.id,
        portals: targets,
        netid_masked: masked,
        encrypted_credentials: encryptedCreds,
        poll_interval_seconds,
        remember_until_logout,
        updated_at: new Date().toISOString(),
      };
      fs.writeFileSync(SESSION_FILE, JSON.stringify(envelope), { mode: 0o600 });
    }

    return NextResponse.json({
      ok: true,
      netid_masked: masked,
      portals: targets,
      remember_until_logout,
      poll_interval_seconds,
      message: remember_until_logout
        ? "Credentials encrypted with AES-256-GCM and remembered until you log out. Live sync ready."
        : "Portal connected for this session.",
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not save encrypted portal session." },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  const supabase = await createRequestSupabase(req);
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }
  const parsed = PatchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Poll interval must be between 15 and 3600 seconds." }, { status: 400 });
  }
  await supabase
    .from("academia_connections")
    .update({ poll_interval_seconds: parsed.data.poll_interval_seconds, updated_at: new Date().toISOString() })
    .eq("user_id", auth.user.id);

  if (isLocalPortalOwner(auth.user) && fs.existsSync(SESSION_FILE)) {
    try {
      const env = JSON.parse(fs.readFileSync(SESSION_FILE, "utf8")) as Record<string, unknown>;
      env.poll_interval_seconds = parsed.data.poll_interval_seconds;
      fs.writeFileSync(SESSION_FILE, JSON.stringify(env), { mode: 0o600 });
    } catch {
      // ignore local file parse issue
    }
  }
  return NextResponse.json({ ok: true, poll_interval_seconds: parsed.data.poll_interval_seconds });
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
