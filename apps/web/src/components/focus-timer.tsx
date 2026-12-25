"use client";

import React, { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { Timer } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useApp } from "@/components/providers";
import { savePersonalRow, type FocusRow } from "@/lib/personal-rows";

export interface FocusState {
  id: string;
  label: string;
  minutes: number;
  /** When the timer ends, or null while paused. */
  endsAt: number | null;
  /** Time left when paused. */
  leftMs: number;
}

const KEY = "cadence-focus";
const EVENT = "cadence-focus-change";

function read(): string {
  try {
    return localStorage.getItem(KEY) ?? "";
  } catch {
    return "";
  }
}

export function setFocus(state: FocusState | null) {
  if (state) localStorage.setItem(KEY, JSON.stringify(state));
  else localStorage.removeItem(KEY);
  window.dispatchEvent(new Event(EVENT));
}

function subscribe(onChange: () => void) {
  window.addEventListener(EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

/** The running timer, shared by every page and tab, with time left updated each second. */
export function useFocus(): { state: FocusState | null; leftMs: number } {
  const raw = useSyncExternalStore(subscribe, read, () => "");
  const state = useMemo<FocusState | null>(() => {
    try {
      return raw ? (JSON.parse(raw) as FocusState) : null;
    } catch {
      return null;
    }
  }, [raw]);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!state?.endsAt) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [state]);
  return { state, leftMs: state ? Math.max(0, state.endsAt ? state.endsAt - now : state.leftMs) : 0 };
}

export function clock(ms: number): string {
  const s = Math.ceil(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** Shows the running timer in the header, and records the session when it ends. */
export function FocusPill() {
  const { user, toast } = useApp();
  const { state, leftMs } = useFocus();
  const supabase = useMemo(() => createClient(), []);
  const finishing = useRef<string | null>(null);

  useEffect(() => {
    if (!state?.endsAt || leftMs > 0 || !user || finishing.current === state.id) return;
    finishing.current = state.id;
    const row: FocusRow = {
      // The timer's own id, so two open tabs record one session.
      id: state.id,
      created_at: new Date(state.endsAt).toISOString(),
      ended_at: new Date(state.endsAt).toISOString(),
      label: state.label,
      minutes: state.minutes,
    };
    setFocus(null);
    toast("Focus session done", "success", `${state.minutes} minutes${state.label ? ` on ${state.label}` : ""}. Take a short break.`);
    navigator.vibrate?.([200, 100, 200]);
    savePersonalRow(supabase, user.id, "focus_sessions", row)
      .then(() => window.dispatchEvent(new Event("cadence-focus-saved")))
      .catch(() => toast("Session not saved", "error"));
  }, [state, leftMs, user, supabase, toast]);

  if (!state) return null;
  return (
    <Link
      href="/focus"
      aria-label={`Focus timer, ${Math.ceil(leftMs / 60000)} minutes left`}
      className="flex h-9 items-center gap-1.5 rounded-full bg-[var(--primary-soft)] px-3 font-mono-tabular text-xs font-bold text-[var(--primary-ink)]"
    >
      <Timer className="h-3.5 w-3.5" /> {clock(leftMs)}
    </Link>
  );
}
