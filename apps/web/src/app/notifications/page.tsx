"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Bell, CheckCheck, Clock, Trash2 } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { useApp } from "@/components/providers";
import { createClient } from "@/lib/supabase/client";
import { Button, Card, Badge, EmptyState, PageHeader } from "@/components/ui";
import { formatIstDateTime } from "@/lib/utils";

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
  const { user, refreshNotifications, toast } = useApp();
  const supabase = useMemo(() => createClient(), []);
  const [rows, setRows] = useState<NotifRow[]>([]);

  const load = useCallback(async () => {
    if (!user) return;
    const { data } = await supabase
      .from("notifications")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(40);
    setRows((data ?? []) as NotifRow[]);
  }, [supabase, user]);

  useEffect(() => {
    void load();
  }, [load]);

  async function markRead(id: string) {
    await supabase.from("notifications").update({ delivery_status: "read", read_at: new Date().toISOString() }).eq("id", id);
    await refreshNotifications();
    void load();
  }

  async function snooze(id: string) {
    await supabase
      .from("notifications")
      .update({ delivery_status: "snoozed", snoozed_until: new Date(Date.now() + 3600000).toISOString() })
      .eq("id", id);
    toast("Snoozed for 1 hour", "info");
    await refreshNotifications();
    void load();
  }

  async function remove(id: string) {
    await supabase.from("notifications").delete().eq("id", id);
    await refreshNotifications();
    void load();
  }

  async function markAllRead() {
    if (!user) return;
    await supabase.from("notifications").update({ delivery_status: "read", read_at: new Date().toISOString() }).eq("user_id", user.id).eq("delivery_status", "unread");
    await refreshNotifications();
    toast("All caught up!", "success");
    void load();
  }

  return (
    <AppShell>
      <PageHeader
        eyebrow="Phase 8 · Real-Time Inbox"
        title="Notifications"
        subtitle="Bookings, academic conflict alerts, follow-up reminders & study proposals synced live via Supabase Realtime."
        actions={
          <Button variant="outline" onClick={() => void markAllRead()}>
            <CheckCheck className="h-4 w-4" /> Mark All Read
          </Button>
        }
      />

      {rows.length === 0 ? (
        <EmptyState
          icon={<Bell className="h-6 w-6" />}
          title="All quiet here"
          description="New bookings, rescheduling alerts, follow-up reminders, and academic updates will appear instantly."
        />
      ) : (
        <div className="space-y-3">
          {rows.map((n) => (
            <Card
              key={n.id}
              className={`flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between ${
                n.delivery_status === "unread" ? "border-[var(--primary)]/50 bg-[var(--primary-soft)]/20" : ""
              }`}
            >
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={n.delivery_status === "unread" ? "teal" : "neutral"}>{n.kind.replace("_", " ")}</Badge>
                  <span className="font-mono-tabular text-[11px] text-[var(--text-muted)]">{formatIstDateTime(n.created_at)}</span>
                </div>
                <h3 className="mt-1.5 text-sm font-bold">{n.title}</h3>
                <p className="text-xs text-[var(--text-muted)]">{n.body}</p>
                {n.deep_link && (
                  <Link href={n.deep_link} className="mt-1.5 inline-block text-xs font-semibold text-[var(--primary)] hover:underline">
                    Open →
                  </Link>
                )}
              </div>
              <div className="flex items-center gap-1.5">
                {n.delivery_status === "unread" && (
                  <Button size="sm" variant="secondary" onClick={() => void markRead(n.id)}>Read</Button>
                )}
                <Button size="sm" variant="ghost" onClick={() => void snooze(n.id)} aria-label="Snooze 1 hour">
                  <Clock className="h-3.5 w-3.5" />
                </Button>
                <Button size="sm" variant="ghost" onClick={() => void remove(n.id)} aria-label="Delete notification">
                  <Trash2 className="h-3.5 w-3.5 text-[var(--danger)]" />
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}
    </AppShell>
  );
}
