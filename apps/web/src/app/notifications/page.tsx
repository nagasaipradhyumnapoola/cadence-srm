"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Bell, CheckCheck, Trash2 } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { useApp } from "@/components/providers";
import { createClient } from "@/lib/supabase/client";
import { Button, Card, EmptyState, PageHeader, Skeleton } from "@/components/ui";
import { cn, formatIstDateTime } from "@/lib/utils";

interface NotifRow {
  id: string;
  kind: string;
  title: string;
  body: string;
  deep_link: string | null;
  delivery_status: string;
  created_at: string;
}

export default function NotificationsPage() {
  return (
    <AppShell>
      <Notifications />
    </AppShell>
  );
}

function Notifications() {
  const { user, refreshNotifications, toast } = useApp();
  const supabase = useMemo(() => createClient(), []);
  const [rows, setRows] = useState<NotifRow[] | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    if (!user) return;
    const { data, error } = await supabase
      .from("notifications")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(60);
    setFailed(Boolean(error));
    if (!error) setRows((data ?? []) as NotifRow[]);
  }, [supabase, user]);

  useEffect(() => {
    if (!user) return;
    void load();
    const channel = supabase
      .channel(`notifications-page-${user.id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "notifications", filter: `user_id=eq.${user.id}` }, () => void load())
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [load, supabase, user]);

  async function run(change: PromiseLike<{ error: { message: string } | null }>) {
    const { error } = await change;
    if (error) toast("That did not save", "error", error.message);
    await Promise.all([refreshNotifications(), load()]);
  }
  const table = () => supabase.from("notifications");
  const read = () => ({ delivery_status: "read", read_at: new Date().toISOString() });
  const unread = rows?.some((n) => n.delivery_status === "unread");

  return (
    <>
      <PageHeader
        title="Notifications"
        actions={
          unread && user ? (
            <Button variant="outline" onClick={() => void run(table().update(read()).eq("user_id", user.id).eq("delivery_status", "unread"))}>
              <CheckCheck className="h-4 w-4" /> Mark all as read
            </Button>
          ) : undefined
        }
      />
      {failed ? (
        <EmptyState icon={<Bell className="h-5 w-5" />} title="Notifications did not load" description="Check your connection and try again." action={<Button onClick={() => void load()}>Try again</Button>} />
      ) : !rows ? (
        <Skeleton className="h-64" />
      ) : rows.length === 0 ? (
        <EmptyState icon={<Bell className="h-5 w-5" />} title="Nothing new" description="Exam dates from your class, new marks, and meeting requests show here." />
      ) : (
        <Card className="divide-y divide-[var(--border)] p-0">
          {rows.map((n) => {
            const fresh = n.delivery_status === "unread";
            const text = (
              <>
                <span className="flex items-center gap-2 text-sm font-semibold">
                  {fresh && <span className="h-2 w-2 shrink-0 rounded-full bg-[var(--primary)]"><span className="sr-only">New</span></span>}
                  {n.title}
                </span>
                <span className="mt-0.5 block break-words text-sm text-[var(--text-muted)]">{n.body}</span>
                <span className="mt-1 block text-xs text-[var(--text-muted)]">{formatIstDateTime(n.created_at)}</span>
              </>
            );
            const markRead = () => fresh && void run(table().update(read()).eq("id", n.id));
            return (
              <div key={n.id} className={cn("flex items-start gap-1 pr-1", fresh && "bg-[var(--primary-soft)]")}>
                {n.deep_link ? (
                  <Link href={n.deep_link} onClick={markRead} className="min-w-0 flex-1 px-4 py-3">{text}</Link>
                ) : (
                  <button type="button" onClick={markRead} className={cn("min-w-0 flex-1 px-4 py-3 text-left", fresh && "cursor-pointer")}>{text}</button>
                )}
                <Button variant="ghost" size="icon" aria-label={`Delete: ${n.title}`} onClick={() => void run(table().delete().eq("id", n.id))}>
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            );
          })}
        </Card>
      )}
    </>
  );
}
