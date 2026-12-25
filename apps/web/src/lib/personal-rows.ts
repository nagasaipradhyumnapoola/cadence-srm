"use client";

import { useCallback, useEffect, useId, useMemo, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";
import { useApp } from "@/components/providers";
import { PREFIX } from "@/lib/clear-rows";

/**
 * A student's own rows. They save to the account, with a copy on the device.
 * Anything the server could not take (offline, or its table not set up yet) waits on the device
 * and goes up the next time the page loads.
 */
export type PersonalTable = "student_tasks" | "student_notes" | "study_bookmarks" | "focus_sessions";

export interface PersonalRow {
  id: string;
  created_at: string;
}

export interface TaskRow extends PersonalRow {
  title: string;
  course_code: string | null;
  due_at: string | null;
  important: boolean;
  done_at: string | null;
}

export interface NoteRow extends PersonalRow {
  title: string;
  body: string;
  subject: string | null;
  pinned: boolean;
  updated_at: string;
}

export interface BookmarkRow extends PersonalRow {
  resource_key: string;
  slug: string;
  subject: string;
  name: string;
}

export interface FocusRow extends PersonalRow {
  label: string;
  minutes: number;
  ended_at: string;
}

type Stored<T> = T & { _waiting?: true };
interface DbError {
  code?: string;
  message: string;
}

const cacheKey = (uid: string, table: PersonalTable) => `${PREFIX}:${uid}:${table}`;

function readCache<T>(uid: string, table: PersonalTable): Stored<T>[] {
  try {
    const rows = JSON.parse(localStorage.getItem(cacheKey(uid, table)) ?? "[]");
    return Array.isArray(rows) ? rows : [];
  } catch {
    return [];
  }
}

function writeCache<T>(uid: string, table: PersonalTable, rows: Stored<T>[]) {
  try {
    localStorage.setItem(cacheKey(uid, table), JSON.stringify(rows));
  } catch {
    // Storage is full or blocked. The account copy still works.
  }
}

/** True when the row should wait on the device instead of being refused. */
function canWait(error: DbError): boolean {
  const noTable = error.code === "PGRST205" || error.code === "42P01";
  const offline = !error.code && /fetch|network|load failed/i.test(error.message);
  return noTable || offline;
}

async function upload<T extends PersonalRow>(supabase: SupabaseClient, uid: string, table: PersonalTable, rows: Stored<T>[]) {
  const clean = rows.map(({ _waiting, ...row }) => ({ ...row, user_id: uid }));
  const { error } = await supabase.from(table).upsert(clean, { onConflict: "id" });
  // 23505: this file is already saved from another device.
  return error && !(table === "study_bookmarks" && error.code === "23505") ? (error as DbError) : null;
}

/** Saves one row without loading the rest. Throws when the server refuses the row. */
export async function savePersonalRow<T extends PersonalRow>(
  supabase: SupabaseClient,
  uid: string,
  table: PersonalTable,
  row: T
): Promise<"account" | "device"> {
  const error = await upload(supabase, uid, table, [row]);
  if (error && !canWait(error)) throw new Error(error.message);
  const saved: Stored<T> = error ? { ...row, _waiting: true } : row;
  writeCache<T>(uid, table, [saved, ...readCache<T>(uid, table).filter((r) => (r as PersonalRow).id !== row.id)]);
  return error ? "device" : "account";
}

export function usePersonalRows<T extends PersonalRow>(table: PersonalTable) {
  const { user, toast } = useApp();
  const supabase = useMemo(() => createClient(), []);
  const channelId = useId();
  const uid = user?.id ?? null;
  const [rows, setRows] = useState<T[]>([]);
  const [loading, setLoading] = useState(true);
  const [onDevice, setOnDevice] = useState(false);

  const show = useCallback((stored: Stored<T>[]) => {
    setRows(stored);
    setOnDevice(stored.some((r) => r._waiting));
  }, []);

  const load = useCallback(async () => {
    if (!uid) return;
    const waiting = readCache<T>(uid, table).filter((r) => r._waiting);
    if (waiting.length) {
      const error = await upload(supabase, uid, table, waiting);
      if (error) {
        show(readCache<T>(uid, table));
        setLoading(false);
        return;
      }
    }
    const { data, error } = await supabase.from(table).select("*").order("created_at", { ascending: false }).limit(500);
    if (error) show(readCache<T>(uid, table));
    else {
      const fresh = (data ?? []) as unknown as T[];
      writeCache<T>(uid, table, fresh);
      show(fresh);
    }
    setLoading(false);
  }, [supabase, uid, table, show]);

  useEffect(() => {
    if (!uid) {
      setRows([]);
      return;
    }
    show(readCache<T>(uid, table));
    void load();
    const channel = supabase
      .channel(`${table}-${uid}-${channelId}`)
      .on("postgres_changes", { event: "*", schema: "public", table, filter: `user_id=eq.${uid}` }, () => void load())
      .subscribe();
    const online = () => void load();
    window.addEventListener("online", online);
    return () => {
      window.removeEventListener("online", online);
      void supabase.removeChannel(channel);
    };
  }, [supabase, uid, table, channelId, load, show]);

  const save = useCallback(
    async (row: T): Promise<boolean> => {
      if (!uid) return false;
      setRows((prev) => (prev.some((r) => r.id === row.id) ? prev.map((r) => (r.id === row.id ? row : r)) : [row, ...prev]));
      try {
        const where = await savePersonalRow(supabase, uid, table, row);
        if (where === "device") setOnDevice(true);
        return true;
      } catch (err) {
        setRows(readCache<T>(uid, table));
        toast("Not saved", "error", err instanceof Error ? err.message : undefined);
        return false;
      }
    },
    [supabase, uid, table, toast]
  );

  const remove = useCallback(
    async (id: string): Promise<boolean> => {
      if (!uid) return false;
      const before = readCache<T>(uid, table);
      const onlyHere = before.find((r) => (r as PersonalRow).id === id)?._waiting;
      setRows((prev) => prev.filter((r) => r.id !== id));
      const { error } = await supabase.from(table).delete().eq("id", id);
      if (error && !(onlyHere && canWait(error))) {
        setRows(before);
        toast("Not deleted", "error", canWait(error) ? "Connect to the internet and try again." : error.message);
        return false;
      }
      writeCache<T>(uid, table, readCache<T>(uid, table).filter((r) => (r as PersonalRow).id !== id));
      return true;
    },
    [supabase, uid, table, toast]
  );

  return { rows, loading: loading && rows.length === 0, onDevice, save, remove };
}

export function newRow(): PersonalRow {
  return { id: crypto.randomUUID(), created_at: new Date().toISOString() };
}
