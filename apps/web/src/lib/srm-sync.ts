import type { SupabaseClient } from "@supabase/supabase-js";
import { getCalendarDay, getTodayIsoIST, parsePortalGrids, type PortalSection } from "@cadence/shared";
import { askDevice, devicePlatform, type Answer } from "@/lib/device";
import { extractGrids } from "@/lib/portal-capture";

/**
 * Brings a student's own Academia pages into Cadence through the phone or Windows app.
 *
 * The app holds the SRM session and hands over one page at a time. The page is read here, so a change on
 * SRM's side needs no new app. Browsers cannot do this: no site may read another site's pages.
 *
 * Only Academia is read. SRM's Student Portal forbids automated tools, so it is never opened from here.
 */
const PAGES: Array<{ step: SrmStep; page: string; needs: PortalSection }> = [
  { step: "timetable", page: "My_Time_Table_2023_24", needs: "timetable" },
  { step: "attendance", page: "My_Attendance", needs: "attendance" },
];
export const SRM_STALE = 30 * 60_000;
const RETRY_AFTER = 10 * 60_000;
const SAVED = "cadence-srm";

export type SrmStep = "signing_in" | "timetable" | "attendance" | "saving";
export type SrmProblem = "signed_out" | "offline" | "server" | "busy" | "changed" | "closed" | "unsupported" | "save";
export interface SrmSummary {
  imported_enrollments: number;
  new_records: number;
  updated_records: number;
  changes: string[];
}
export type SrmResult = { ok: true; summary: SrmSummary; missing: PortalSection[]; closed: PortalSection[] } | { ok: false; problem: SrmProblem };

interface SrmState {
  /** Null while it is not known yet. */
  supported: boolean | null;
  connected: boolean;
  step: SrmStep | null;
  result: SrmResult | null;
}

export const SRM_START: SrmState = { supported: null, connected: false, step: null, result: null };
let state = SRM_START;
const listeners = new Set<() => void>();

export const srmStore = {
  get: () => state,
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  },
};

function set(next: Partial<SrmState>) {
  state = { ...state, ...next };
  listeners.forEach((l) => l());
}

interface Saved {
  user: string;
  tried: number;
  synced: number;
}

function saved(user: string): Saved {
  try {
    const value = JSON.parse(localStorage.getItem(SAVED) ?? "null") as Saved | null;
    if (value?.user === user) return value;
  } catch {
    // Start again.
  }
  return { user, tried: 0, synced: 0 };
}

const remember = (value: Saved) => localStorage.setItem(SAVED, JSON.stringify(value));

/** Whether this app can sign in to SRM, and whether this account has. */
export async function checkSrm(user: string): Promise<boolean> {
  const answer = devicePlatform() ? await askDevice({ type: "srm.status", user }, 15_000) : null;
  const srm = answer?.srm;
  set({ supported: Boolean(srm && srm.error !== "unsupported"), connected: Boolean(srm?.connected) });
  return state.connected;
}

/** Opens SRM's own sign-in inside the app, then brings everything in. Null when the student closed it. */
export async function connectSrm(supabase: SupabaseClient, user: string): Promise<SrmResult | null> {
  set({ step: "signing_in", result: null });
  const answer = await askDevice({ type: "srm.signin", user }, 0);
  if (!answer?.srm?.connected) {
    const problem = answer?.srm?.error;
    set({ step: null, result: problem ? { ok: false, problem } : null });
    return state.result;
  }
  set({ connected: true });
  const { data } = await supabase.from("academia_connections").select("scope").eq("user_id", user).maybeSingle();
  await supabase.from("academia_connections").upsert(
    {
      user_id: user,
      portal: "academia",
      scope: { ...((data?.scope as Record<string, unknown> | null) ?? {}), consented_at: new Date().toISOString() },
      needs_user_action: null,
      sync_error: null,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id" }
  );
  return syncSrm(supabase, user);
}

const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** A dropped connection or a busy server gets two more tries, further apart each time. */
async function readPage(user: string, page: string, wait: number): Promise<NonNullable<Answer["srm"]>> {
  for (let attempt = 0; ; attempt++) {
    const srm = (await askDevice({ type: "srm.page", user, page }, 45_000))?.srm ?? { connected: true, error: "offline" as const };
    if (attempt === 2 || (srm.error !== "offline" && srm.error !== "server")) return srm;
    await pause(wait * 4 ** attempt);
  }
}

let running: Promise<SrmResult> | null = null;

/** One at a time, however many places ask for it. */
export function syncSrm(supabase: SupabaseClient, user: string, wait = 1000): Promise<SrmResult> {
  running ??= run(supabase, user, wait)
    .catch((): SrmResult => ({ ok: false, problem: "save" }))
    .then((result) => {
      set({ step: null, result, ...(!result.ok && result.problem === "signed_out" ? { connected: false } : {}) });
      return result;
    })
    .finally(() => {
      running = null;
    });
  return running;
}

async function run(supabase: SupabaseClient, user: string, wait: number): Promise<SrmResult> {
  const before = saved(user);
  remember({ ...before, tried: Date.now() });
  const grids = [];
  const closed: PortalSection[] = [];
  for (const { step, page, needs } of PAGES) {
    set({ step, result: null });
    const srm = await readPage(user, page, wait);
    // SRM hides some pages between semesters. The others still come in.
    if (srm.error === "closed") {
      closed.push(needs);
      continue;
    }
    if (srm.error || !srm.html) return failed(supabase, user, srm.error ?? "changed");
    grids.push(...extractGrids({ html: srm.html }));
  }

  if (closed.length === PAGES.length) return failed(supabase, user, "closed");

  const term = getCalendarDay(getTodayIsoIST())?.term ?? "2026-27-odd";
  const read = parsePortalGrids(grids, term);
  const missing = PAGES.map((p) => p.needs).filter((s) => !read.sections.includes(s));
  // Nothing readable on the open pages means SRM changed them. What was saved before stays as it is.
  if (missing.length === PAGES.length) return failed(supabase, user, "changed");

  set({ step: "saving" });
  let summary: SrmSummary | null = null;
  try {
    const res = await fetch("/api/v1/academia/import", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        portal: "academia",
        // A partly read timetable must not retire the courses it missed.
        complete_sections: read.sections.filter((s) => s !== "timetable" || read.skipped === 0),
        profile: read.profile,
        enrollments: read.enrollments.map((e) => ({ ...e, source_type: "academia_snapshot" })),
        records: read.records,
      }),
    });
    if (res.ok) summary = (await res.json()) as SrmSummary;
  } catch {
    return failed(supabase, user, "offline");
  }
  if (!summary) return failed(supabase, user, "save");
  remember({ user, tried: Date.now(), synced: Date.now() });
  return { ok: true, summary, missing, closed };
}

/** Saved courses and marks are never touched here. Only the connection says what went wrong. */
async function failed(supabase: SupabaseClient, user: string, problem: SrmProblem): Promise<SrmResult> {
  if (problem === "signed_out" || problem === "changed") {
    const reauth = problem === "signed_out";
    const { data } = await supabase
      .from("academia_connections")
      .update({ sync_status: reauth ? "needs_reauth" : "error", needs_user_action: reauth ? "sign_in" : null, sync_error: problem, last_checked_at: new Date().toISOString() })
      .eq("user_id", user)
      .neq("sync_status", reauth ? "needs_reauth" : "error")
      .select("user_id");
    // Told once, when it happens.
    if (reauth && data?.length) {
      await supabase.from("notifications").insert({
        user_id: user,
        kind: "academic_update",
        title: "Sign in to SRM again",
        body: "Your SRM sign-in ran out. Your saved courses and marks stay, but new ones wait until you sign in.",
        deep_link: "/connect",
      });
    }
  }
  return { ok: false, problem };
}

/** Runs by itself when the student opens the app, comes back to it, or keeps it open. Does nothing while the saved data is fresh. */
export async function autoSyncSrm(supabase: SupabaseClient, user: string, now = Date.now()): Promise<void> {
  if (!devicePlatform() || running || state.step) return;
  if (!(await checkSrm(user))) return;
  const last = saved(user);
  if (now - last.synced >= SRM_STALE && now - last.tried > RETRY_AFTER) await syncSrm(supabase, user);
}

/** Ends the SRM session on this device. */
export async function forgetSrm(user: string): Promise<void> {
  localStorage.removeItem(SAVED);
  if (devicePlatform()) await askDevice({ type: "srm.disconnect", user });
  set({ connected: false, step: null, result: null });
}

/** Disconnects, and deletes what came from SRM when asked. Courses typed in by hand stay. */
export async function disconnectSrm(supabase: SupabaseClient, user: string, deleteData: boolean): Promise<boolean> {
  await forgetSrm(user);
  const connection = await supabase
    .from("academia_connections")
    .update({ sync_status: "not_connected", needs_user_action: null, sync_error: null, scope: {}, updated_at: new Date().toISOString(), ...(deleteData ? { last_sync_at: null, last_change_at: null } : {}) })
    .eq("user_id", user);
  if (connection.error || !deleteData) return !connection.error;
  const deleted = await Promise.all(
    ["student_enrollments", "student_academic_records"].map((table) => supabase.from(table).delete().eq("user_id", user).neq("source_type", "manual"))
  );
  return deleted.every((r) => !r.error);
}
