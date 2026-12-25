"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import {
  ArrowRight,
  Download,
  CalendarClock,
  Users,
  Sun,
  Moon,
  Compass,
  GraduationCap,
} from "lucide-react";
import { PipAvatar } from "@/components/pip-pet";
import { AgentTheatre } from "@/components/agent-theatre";
import { Button, Badge } from "@/components/ui";
import { useApp } from "@/components/providers";

interface LiveStats {
  day_order: number | null;
  today_ist: string;
  today_status: string;
  database?: { calendar_rows: number; verified_events: number };
  pyq_api?: { ok: boolean; indexed_courses?: number };
}

export default function LandingPage() {
  const { theme, toggleTheme, user } = useApp();
  const [live, setLive] = useState<LiveStats | null>(null);

  useEffect(() => {
    fetch("/api/v1/health")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setLive(d))
      .catch(() => {});
  }, []);

  return (
    <div className="min-h-dvh bg-[var(--bg)] text-[var(--text)]">
      {/* Header */}
      <header className="sticky top-0 z-40 border-b border-[var(--border)] bg-[var(--bg)]/85 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--primary)] font-mono-tabular text-xs font-black text-white dark:text-[#042f2e]">
              C.
            </div>
            <span className="text-sm font-extrabold tracking-tight">Cadence</span>
          </Link>
          <div className="flex items-center gap-2">
            <Link href="/downloads" className="px-2 text-xs font-semibold text-[var(--text-muted)] hover:text-[var(--text)]">
              Downloads
            </Link>
            <button
              type="button"
              aria-label="Toggle theme"
              onClick={toggleTheme}
              className="cursor-pointer rounded-lg p-2 text-[var(--text-muted)] hover:bg-[var(--surface-muted)]"
            >
              {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <Link href={user ? "/scheduling" : "/auth"}>
              <Button size="sm" className="whitespace-nowrap">
                {user ? "Open" : "Sign in"}
                <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </Link>
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="mx-auto grid max-w-5xl gap-10 px-4 py-16 sm:px-6 md:grid-cols-12 md:items-center md:py-24">
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4 }}
          className="md:col-span-7"
        >
          <Badge tone="amber" className="mb-4">
            {live?.day_order ? `Day Order ${live.day_order}` : live?.today_status === "holiday" ? "Holiday" : "SRMIST KTR"}
          </Badge>

          <h1 className="text-balance text-4xl font-extrabold leading-[1.08] tracking-tight sm:text-5xl">
            Schedule around <span className="text-[var(--primary)]">campus life.</span>
          </h1>
          <p className="mt-4 max-w-md text-base text-[var(--text-muted)]">
            Booking links, contacts, events, notes, and past papers — with Pip across web, Android, and Windows.
          </p>

          <div className="mt-7 flex flex-wrap items-center gap-3">
            <Link href={user ? "/scheduling" : "/auth"}>
              <Button size="lg" className="whitespace-nowrap">
                Get started
                <ArrowRight className="h-4 w-4" />
              </Button>
            </Link>
            <Link href="/downloads">
              <Button size="lg" variant="outline" className="whitespace-nowrap">
                <Download className="h-4 w-4" />
                Downloads
              </Button>
            </Link>
          </div>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, scale: 0.97 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.4, delay: 0.08 }}
          className="md:col-span-5"
        >
          <div className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-sm">
            <div className="flex items-center gap-3 pb-4">
              <PipAvatar mood="happy" size={50} />
              <div>
                <p className="text-sm font-bold">Pip</p>
                <p className="font-mono-tabular text-[11px] text-[var(--text-muted)]">
                  {live?.today_ist ?? "SRMIST KTR"} · {live?.day_order ? `DO ${live.day_order}` : live?.today_status === "holiday" ? "Holiday" : "Live"}
                </p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2.5 border-t border-[var(--border)] pt-4">
              <div className="rounded-xl bg-[var(--bg)] p-3">
                <p className="font-mono-tabular text-xl font-extrabold text-[var(--primary)]">
                  {live?.database?.verified_events ?? "—"}
                </p>
                <p className="text-[11px] text-[var(--text-muted)]">Events</p>
              </div>
              <div className="rounded-xl bg-[var(--bg)] p-3">
                <p className="font-mono-tabular text-xl font-extrabold text-[var(--accent)]">
                  {live?.pyq_api?.indexed_courses ? live.pyq_api.indexed_courses.toLocaleString() : "—"}
                </p>
                <p className="text-[11px] text-[var(--text-muted)]">PYQ Courses</p>
              </div>
            </div>
          </div>
        </motion.div>
      </section>

      {/* Core 4 */}
      <section className="mx-auto max-w-5xl px-4 pb-12 sm:px-6">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { icon: CalendarClock, title: "Scheduling", desc: "Shareable conflict-free links.", href: "/scheduling" },
            { icon: Users, title: "Contacts", desc: "Notes, history & follow-ups.", href: "/contacts" },
            { icon: Compass, title: "Discover", desc: "SRM & Chennai events.", href: "/discover" },
            { icon: GraduationCap, title: "Academics", desc: "Notes, PYQs & tools.", href: "/academics" },
          ].map((f) => {
            const Icon = f.icon;
            return (
              <Link
                key={f.title}
                href={f.href}
                className="group rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 transition-all hover:border-[var(--primary)]/50"
              >
                <Icon className="h-5 w-5 text-[var(--primary)]" />
                <h2 className="mt-3 text-sm font-bold">{f.title}</h2>
                <p className="mt-1 text-xs text-[var(--text-muted)]">{f.desc}</p>
              </Link>
            );
          })}
        </div>
      </section>

      {/* Compact Smart Features */}
      <section className="mx-auto max-w-5xl px-4 pb-14 sm:px-6">
        <AgentTheatre />
      </section>

      {/* Sleek Download Strip */}
      <footer className="border-t border-[var(--border)]">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4 px-4 py-7 sm:px-6">
          <div className="flex items-center gap-3">
            <PipAvatar mood="wave" theme="amber" size={38} />
            <p className="text-sm font-semibold">Cadence for Android & Windows</p>
          </div>
          <Link href="/downloads" className="shrink-0">
            <Button size="sm" variant="accent" className="whitespace-nowrap">
              <Download className="h-3.5 w-3.5 shrink-0" />
              Get Apps
            </Button>
          </Link>
        </div>
      </footer>
    </div>
  );
}
