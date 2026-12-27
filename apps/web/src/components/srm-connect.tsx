"use client";

import React, { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, Link2, Loader2, RefreshCw, ShieldCheck, Smartphone, TriangleAlert, Unlink } from "lucide-react";
import { useApp } from "@/components/providers";
import { Button, Card, Modal, Skeleton } from "@/components/ui";
import { checkSrm, connectSrm, disconnectSrm, SRM_START, srmStore, syncSrm, type SrmProblem, type SrmStep } from "@/lib/srm-sync";
import { devicePlatform } from "@/lib/device";
import { NEWEST, outsideApp } from "@/lib/releases";
import { createClient } from "@/lib/supabase/client";
import { cn, formatIstDateTime } from "@/lib/utils";

interface Connection {
  sync_status: string;
  last_sync_at: string | null;
  scope: { sections?: Record<string, string>; consented_at?: string } | null;
}

const STEPS: Array<[SrmStep, string]> = [
  ["signing_in", "Signing in"],
  ["timetable", "Courses and timetable"],
  ["attendance", "Attendance and test marks"],
  ["saving", "Saving"],
];

const PROBLEM: Record<SrmProblem, string> = {
  signed_out: "Your SRM sign-in ran out. Sign in again to get new data.",
  offline: "No connection. Check your internet, then try again.",
  server: "SRM's site is not answering right now. Try again later.",
  busy: "That was a lot of updates in a short time. Try again in an hour.",
  changed: "SRM's page looks different today and could not be read. You can still copy the page below.",
  closed: "You are signed in, but SRM is not showing your pages right now. This can happen between semesters. Cadence tries again when you open it.",
  unsupported: "This phone needs a newer Android System WebView. Update it in the Play Store.",
  save: "Your SRM pages were read but not saved. Try again.",
};

const KINDS: Array<[string, string]> = [
  ["timetable", "Timetable"],
  ["attendance", "Attendance"],
  ["marks", "Test marks"],
];

export function useSrm() {
  return useSyncExternalStore(srmStore.subscribe, srmStore.get, () => SRM_START);
}

export function useSrmConnection() {
  const { user } = useApp();
  const supabase = useMemo(() => createClient(), []);
  const [connection, setConnection] = useState<Connection | null | undefined>(undefined);
  const uid = user?.id;
  const load = useCallback(async () => {
    if (!uid) return;
    const { data, error } = await supabase.from("academia_connections").select("sync_status,last_sync_at,scope").eq("user_id", uid).maybeSingle();
    if (!error) setConnection(data as Connection | null);
  }, [supabase, uid]);
  useEffect(() => {
    if (!uid) return;
    void load();
    const channel = supabase
      .channel(`srm-${uid}-${Math.random()}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "academia_connections", filter: `user_id=eq.${uid}` }, () => void load())
      .subscribe();
    return () => void supabase.removeChannel(channel);
  }, [supabase, uid, load]);
  return { connection, load };
}

/** Shown where courses are, only when they may be out of date. */
export function SrmStale() {
  const { connection } = useSrmConnection();
  if (connection?.sync_status !== "needs_reauth" && connection?.sync_status !== "error") return null;
  return (
    <Link href="/connect" className="mb-6 flex items-center gap-3 rounded-2xl border border-(--accent)/40 p-4 text-sm leading-snug">
      <TriangleAlert className="size-5 shrink-0 text-(--accent)" aria-hidden />
      <span>
        {connection.sync_status === "needs_reauth" ? "Your SRM sign-in ran out." : "SRM's page could not be read."}{" "}
        {connection.last_sync_at && `This is from ${formatIstDateTime(connection.last_sync_at)}. `}
        <span className="font-semibold underline">Fix it</span>
      </span>
    </Link>
  );
}

export function SrmConnect({ onPaste }: { onPaste: () => void }) {
  const { user, toast, refreshProfile } = useApp();
  const supabase = useMemo(() => createClient(), []);
  const srm = useSrm();
  const router = useRouter();
  const { connection, load } = useSrmConnection();
  const [leaving, setLeaving] = useState(false);
  const uid = user?.id;

  useEffect(() => {
    if (uid) void checkSrm(uid);
  }, [uid]);

  async function run(connect: boolean) {
    if (!uid) return;
    const result = connect ? await connectSrm(supabase, uid) : await syncSrm(supabase, uid);
    if (result?.ok) {
      toast(connect ? "SRM connected" : "Up to date", "success", result.closed.includes("attendance") ? "SRM is not showing attendance and test marks right now. They come in when it does." : undefined);
      await refreshProfile();
      if (connect) return router.push("/today");
    }
    await load();
  }

  async function leave(deleteData: boolean) {
    if (!uid) return;
    const done = await disconnectSrm(supabase, uid, deleteData);
    setLeaving(false);
    await load();
    toast(done ? "SRM disconnected" : "Not finished", done ? "info" : "error", done ? undefined : "Check your connection and try again.");
  }

  if (!uid || srm.supported === null || connection === undefined) return <Skeleton className="h-72" />;

  const last = connection?.last_sync_at ? formatIstDateTime(connection.last_sync_at) : null;
  const working = srm.step !== null;
  const problem = srm.result && !srm.result.ok ? srm.result.problem : connection?.sync_status === "needs_reauth" && !srm.connected ? "signed_out" : null;
  const sections = connection?.scope?.sections ?? {};
  const hidden = srm.result?.ok && srm.result.closed.includes("attendance") ? ["attendance", "marks"] : [];
  const byPhone = !srm.supported && Boolean(connection?.scope?.consented_at) && connection?.sync_status !== "not_connected";

  return (
    <Card className="p-6 sm:p-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-2xl sm:text-3xl">SRM Academia</h2>
          <p className="mt-2 flex items-center gap-2 text-sm text-muted-foreground" role="status">
            <span className={cn("size-2.5 shrink-0 rounded-full", srm.connected || (byPhone && problem === null) ? "bg-(--success)" : problem ? "bg-(--accent)" : "bg-foreground/25")} aria-hidden />
            {srm.connected ? "Connected on this device" : byPhone ? (problem ? "Needs a new sign-in" : "Connected in your Cadence app") : problem ? "Needs a new sign-in" : "Not connected"}
          </p>
          {last && <p className="mt-1 text-sm text-muted-foreground">Last updated {last}</p>}
        </div>
        {srm.connected && !working && (
          <Button onClick={() => void run(false)}>
            <RefreshCw className="size-4" /> Sync now
          </Button>
        )}
      </div>

      {working ? (
        <ol className="mt-6 flex flex-col gap-3" aria-live="polite">
          {STEPS.map(([step, label], i) => {
            const at = STEPS.findIndex(([s]) => s === srm.step);
            return (
              <li key={step} className={cn("flex items-center gap-3", i > at && "text-muted-foreground")}>
                <span className="flex size-6 shrink-0 items-center justify-center" aria-hidden>
                  {i < at ? <Check className="size-5 text-(--success)" /> : i === at ? <Loader2 className="size-5 animate-spin" /> : <span className="size-2 rounded-full bg-foreground/25" />}
                </span>
                {label}
                <span className="sr-only">{i < at ? ", done" : i === at ? ", now" : ""}</span>
              </li>
            );
          })}
        </ol>
      ) : (
        <>
          {problem && <p className="mt-5 text-sm leading-relaxed text-(--accent)">{PROBLEM[problem]}{last ? " What you had is still here." : ""}</p>}

          {(srm.connected || byPhone) && (
            <ul className="mt-5 divide-y divide-border">
              {KINDS.map(([key, label]) => (
                <li key={key} className="flex min-h-12 items-center justify-between gap-3 py-2">
                  <span>{label}</span>
                  <span className="text-right text-sm text-muted-foreground">{hidden.includes(key) ? "Not open on SRM right now" : !sections[key] ? "Nothing on SRM yet" : formatIstDateTime(sections[key]) === last ? "Up to date" : formatIstDateTime(sections[key])}</span>
                </li>
              ))}
            </ul>
          )}

          {srm.supported && !srm.connected && (
            <>
              <p className="mt-5 max-w-xl leading-relaxed text-muted-foreground">
                Sign in once on SRM&apos;s own page. Your timetable, attendance, test marks, faculty and batch then come in and update by themselves whenever you use the app.
              </p>
              <Button size="lg" className="mt-6 w-full sm:w-auto" onClick={() => void run(true)}>
                <Link2 className="size-5" /> {problem ? "Sign in again" : "Connect SRM Academia"}
              </Button>
              <p className="mt-3 max-w-xl text-sm leading-relaxed text-muted-foreground">By connecting, you allow Cadence to read these pages of your account for you. It never changes anything on SRM.</p>
            </>
          )}

          {!srm.supported && !byPhone && (
            <>
              <p className="mt-5 max-w-xl leading-relaxed text-muted-foreground">
                {devicePlatform()
                  ? "This version of the app cannot connect to SRM yet. Get the new version, open the file, and connect once. You stay signed in."
                  : "Browsers do not let one website read another, so connecting happens in the Cadence app. Sign in there with this same account and connect once. Everything then shows here too."}
              </p>
              <div className="mt-6 flex flex-wrap gap-2">
                <Button size="lg" asChild>
                  {devicePlatform() === "android" ? (
                    <a href={outsideApp(NEWEST[0].download_url)}>
                      <Smartphone className="size-5" /> Update the app
                    </a>
                  ) : (
                    <Link href="/downloads">
                      <Smartphone className="size-5" /> Get the app
                    </Link>
                  )}
                </Button>
                <Button size="lg" variant="outline" onClick={onPaste}>
                  Copy pages instead
                </Button>
              </div>
            </>
          )}
          {byPhone && <p className="mt-4 text-sm leading-relaxed text-muted-foreground">Open Cadence on that device to update now. New data shows here by itself.</p>}

          {(srm.connected || byPhone) && (
            <Button variant="ghost" className="mt-4 -ml-3" onClick={() => setLeaving(true)}>
              <Unlink className="size-4" /> Disconnect
            </Button>
          )}
        </>
      )}

      <p className="mt-6 flex items-start gap-2 border-t border-border pt-5 text-sm leading-relaxed text-muted-foreground">
        <ShieldCheck className="mt-0.5 size-4 shrink-0 text-(--success)" aria-hidden />
        You type your password on SRM&apos;s page, never in Cadence. The sign-in stays locked on your device and is not sent to us. Your register number and phone number are not kept.
      </p>

      <Modal open={leaving} onClose={() => setLeaving(false)} title="Disconnect SRM" description="Cadence stops reading your SRM pages. Do you want to keep the courses, attendance and marks you have now?">
        <div className="flex flex-col gap-2">
          <Button size="lg" onClick={() => void leave(false)}>Disconnect, keep my data</Button>
          <Button size="lg" variant="destructive" onClick={() => void leave(true)}>Disconnect and delete my SRM data</Button>
        </div>
      </Modal>
    </Card>
  );
}
