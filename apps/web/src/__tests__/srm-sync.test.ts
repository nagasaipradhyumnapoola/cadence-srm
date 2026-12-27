import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

const app = vi.hoisted(() => ({ answer: (_: { type: string; page?: string; user?: string }): unknown => null, asked: [] as string[] }));
vi.mock("@/lib/device", () => ({
  devicePlatform: () => "android",
  askDevice: async (message: { type: string; page?: string }) => {
    app.asked.push(message.page ?? message.type);
    return app.answer(message);
  },
}));
vi.mock("@/lib/portal-capture", () => ({ extractGrids: ({ html }: { html: string }) => JSON.parse(html) }));

const HEAD = ["S.No", "Course Code", "Course Title", "Slot", "Room No."];
const TIMETABLE = JSON.stringify([[HEAD, ["1", "26MAB101T", "Calculus", "A", "UB 1"]]]);
const ATTENDANCE = JSON.stringify([[["Course Code", "Course Title", "Category", "Hours Conducted", "Hours Absent"], ["26MAB101T", "Calculus", "Theory", "10", "1"]]]);
const page = (message: { page?: string }) => (message.page === "My_Attendance" ? ATTENDANCE : TIMETABLE);
const good = (m: { page?: string }) => ({ allowed: true, srm: { connected: true, ...(m.page ? { html: page(m) } : {}) } });

/** Remembers what was written, and answers every query the same way. */
function database(rows: unknown[] = [{ user_id: "u1" }]) {
  const writes: Array<[string, string, unknown]> = [];
  const from = (table: string) => {
    const q: Record<string, unknown> = { then: (done: (v: unknown) => void) => done({ data: rows, error: null }), maybeSingle: async () => ({ data: null, error: null }) };
    for (const step of ["select", "eq", "neq"]) q[step] = () => q;
    for (const write of ["update", "insert", "upsert", "delete"]) q[write] = (value: unknown) => (writes.push([table, write, value]), q);
    return q;
  };
  return { client: { from } as unknown as SupabaseClient, writes };
}

const sent: Array<{ complete_sections: string[]; enrollments: unknown[]; records: unknown[] }> = [];
let sync: typeof import("@/lib/srm-sync");

beforeEach(async () => {
  vi.resetModules();
  app.asked = [];
  app.answer = good;
  sent.length = 0;
  const kept = new Map<string, string>();
  vi.stubGlobal("localStorage", { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => kept.set(k, v), removeItem: (k: string) => kept.delete(k) });
  vi.stubGlobal("fetch", async (_: string, init: { body: string }) => {
    sent.push(JSON.parse(init.body));
    return { ok: true, json: async () => ({ imported_enrollments: 1, new_records: 1, updated_records: 0, changes: [] }) };
  });
  sync = await import("@/lib/srm-sync");
});

describe("SRM sync", () => {
  it("reads both pages and saves them once", async () => {
    const result = await sync.syncSrm(database().client, "u1", 0);
    expect(result).toMatchObject({ ok: true, missing: [] });
    expect(app.asked).toEqual(["My_Time_Table_2023_24", "My_Attendance"]);
    expect(sent).toHaveLength(1);
    expect(sent[0].complete_sections).toEqual(["timetable", "attendance"]);
    expect(sent[0].enrollments).toHaveLength(1);
  });

  it("brings everything in right after signing in", async () => {
    expect(await sync.connectSrm(database().client, "u1")).toMatchObject({ ok: true });
    expect(app.asked).toEqual(["srm.signin", "My_Time_Table_2023_24", "My_Attendance"]);
  });

  it("says why when SRM let the student in but gave no pages", async () => {
    app.answer = () => ({ allowed: true, srm: { connected: false, error: "changed" } });
    expect(await sync.connectSrm(database().client, "u1")).toEqual({ ok: false, problem: "changed" });
    app.answer = () => ({ allowed: true, srm: { connected: false } });
    expect(await sync.connectSrm(database().client, "u1")).toBeNull();
    expect(sent).toHaveLength(0);
  });

  it("brings in the rest when SRM has closed a page", async () => {
    app.answer = (m) => (m.page === "My_Attendance" ? { allowed: true, srm: { connected: true, error: "closed" } } : good(m));
    expect(await sync.syncSrm(database().client, "u1", 0)).toMatchObject({ ok: true, closed: ["attendance"] });
    // Attendance that is not named here is left as it was.
    expect(sent[0].complete_sections).toEqual(["timetable"]);
    expect(sent[0].enrollments).toHaveLength(1);
  });

  it("stays signed in when SRM has closed every page", async () => {
    app.answer = () => ({ allowed: true, srm: { connected: true, error: "closed" } });
    const { client, writes } = database();
    expect(await sync.syncSrm(client, "u1", 0)).toEqual({ ok: false, problem: "closed" });
    expect(sent).toHaveLength(0);
    expect(writes).toHaveLength(0);
  });

  it("runs once when asked twice at the same time", async () => {
    const { client } = database();
    await Promise.all([sync.syncSrm(client, "u1", 0), sync.syncSrm(client, "u1", 0)]);
    expect(sent).toHaveLength(1);
  });

  it("tries a dropped page again, then gives up without saving", async () => {
    let drops = 2;
    app.answer = (m) => (m.page && drops-- > 0 ? { allowed: true, srm: { connected: true, error: "offline" } } : good(m));
    expect(await sync.syncSrm(database().client, "u1", 0)).toMatchObject({ ok: true });
    app.answer = () => ({ allowed: true, srm: { connected: true, error: "server" } });
    app.asked = [];
    sent.length = 0;
    expect(await sync.syncSrm(database().client, "u1", 0)).toEqual({ ok: false, problem: "server" });
    expect(app.asked).toHaveLength(3);
    expect(sent).toHaveLength(0);
  });

  it("saves nothing when SRM's pages can no longer be read", async () => {
    app.answer = (m) => ({ allowed: true, srm: { connected: true, ...(m.page ? { html: "[]" } : {}) } });
    const { client, writes } = database();
    expect(await sync.syncSrm(client, "u1", 0)).toEqual({ ok: false, problem: "changed" });
    expect(sent).toHaveLength(0);
    expect(writes.map(([table]) => table)).toEqual(["academia_connections"]);
  });

  it("says once that the sign-in ran out, and touches no saved data", async () => {
    app.answer = (m) => ({ allowed: true, srm: { connected: false, ...(m.page ? { error: "signed_out" } : {}) } });
    const first = database();
    expect(await sync.syncSrm(first.client, "u1", 0)).toEqual({ ok: false, problem: "signed_out" });
    expect(first.writes.map(([table]) => table)).toEqual(["academia_connections", "notifications"]);
    expect(sync.srmStore.get().connected).toBe(false);
    const again = database([]);
    await sync.syncSrm(again.client, "u1", 0);
    expect(again.writes.map(([table]) => table)).toEqual(["academia_connections"]);
  });

  it("syncs on opening only when the data is old", async () => {
    const { client } = database();
    await sync.autoSyncSrm(client, "u1");
    expect(sent).toHaveLength(1);
    await sync.autoSyncSrm(client, "u1", Date.now() + 20 * 60_000);
    expect(sent).toHaveLength(1);
    await sync.autoSyncSrm(client, "u1", Date.now() + 31 * 60_000);
    expect(sent).toHaveLength(2);
  });

  it("deletes SRM data only when asked, and keeps what was typed in by hand", async () => {
    const keep = database();
    expect(await sync.disconnectSrm(keep.client, "u1", false)).toBe(true);
    expect(keep.writes.some(([, write]) => write === "delete")).toBe(false);
    const wipe = database();
    expect(await sync.disconnectSrm(wipe.client, "u1", true)).toBe(true);
    expect(wipe.writes.filter(([, write]) => write === "delete").map(([table]) => table)).toEqual(["student_enrollments", "student_academic_records"]);
    expect(app.asked).toContain("srm.disconnect");
  });
});
