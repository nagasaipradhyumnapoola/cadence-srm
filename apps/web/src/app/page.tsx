"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import {
  ArrowRight,
  Download,
  Smartphone,
  Monitor,
  CalendarClock,
  Users,
  ShieldCheck,
  Sparkles,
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
      {/* Top Navbar */}
      <header className="sticky top-0 z-40 border-b border-[var(--border)] bg-[var(--bg)]/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--primary)] font-mono-tabular text-sm font-black text-white dark:text-[#042f2e]">
              C.
            </div>
            <span className="text-base font-extrabold tracking-tight">Cadence</span>
            <Badge tone="teal" className="hidden sm:inline-flex">SRMIST KTR</Badge>
          </Link>
          <div className="flex items-center gap-2">
            <Link href="/downloads" className="hidden text-xs font-semibold text-[var(--text-muted)] hover:text-[var(--text)] sm:inline-flex sm:px-2">
              Downloads
            </Link>
            <button
              type="button"
              aria-label="Toggle theme"
              onClick={toggleTheme}
              className="cursor-pointer rounded-xl p-2 text-[var(--text-muted)] hover:bg-[var(--surface-muted)]"
            >
              {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <Link href={user ? "/scheduling" : "/auth"}>
              <Button size="sm">
                {user ? "Open Workspace" : "Get Started"}
                <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </Link>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative overflow-hidden border-b border-[var(--border)]">
        <div className="grid-backdrop pointer-events-none absolute inset-0 opacity-45" />
        <div className="relative mx-auto grid max-w-6xl gap-10 px-4 py-14 sm:px-6 md:grid-cols-12 md:items-center md:py-20">
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45 }}
            className="md:col-span-7"
          >
            <div className="mb-4 flex flex-wrap items-center gap-2">
              <Badge tone="amber">
                <Sparkles className="h-3 w-3" />
                {live?.day_order ? `Today · Day Order ${live.day_order}` : live?.today_status === "holiday" ? "Today · Holiday" : "SRMIST KTR 2026–27"}
              </Badge>
              <Badge tone="green">
                {live?.pyq_api?.indexed_courses ? `${live.pyq_api.indexed_courses.toLocaleString()} Courses Indexed` : "Study Hub Built In"}
              </Badge>
            </div>

            <h1 className="text-balance text-4xl font-extrabold leading-[1.08] tracking-tight sm:text-5xl lg:text-6xl">
              Sync people, <span className="text-[var(--primary)]">day orders</span>, and campus life.
            </h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-[var(--text-muted)] sm:text-lg">
              Meet <strong>Cadence</strong> — scheduling, contacts, campus events, notes, and past papers built for SRMIST Kattankulathur. Share smart booking links that respect your classes, and bring <strong>Pip</strong> everywhere on web, Android, and Windows.
            </p>

            <div className="mt-7 flex flex-wrap items-center gap-3">
              <Link href={user ? "/scheduling" : "/auth"}>
                <Button size="lg">
                  Launch Scheduling
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </Link>
              <Link href="/downloads">
                <Button size="lg" variant="outline">
                  <Download className="h-4 w-4 text-[var(--accent)]" />
                  Download App & Desktop Pet
                </Button>
              </Link>
            </div>

            <div className="mt-6 flex flex-wrap items-center gap-5 text-xs font-medium text-[var(--text-muted)]">
              <span className="flex items-center gap-1.5">
                <Smartphone className="h-4 w-4 text-[var(--primary)]" /> Android App
              </span>
              <span className="flex items-center gap-1.5">
                <Monitor className="h-4 w-4 text-[var(--accent)]" /> Windows App + Floating Pet
              </span>
              <span className="flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 text-[var(--success)]" /> Automatic conflict protection
              </span>
            </div>
          </motion.div>

          {/* Live Hero Summary Card featuring Pip */}
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ type: "spring", stiffness: 220, damping: 24, delay: 0.1 }}
            className="md:col-span-5"
          >
            <div className="relative rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-xl">
              <div className="flex items-center justify-between border-b border-[var(--border)] pb-4">
                <div className="flex items-center gap-3">
                  <PipAvatar mood="happy" size={56} />
                  <div>
                    <p className="text-sm font-extrabold text-[var(--text)]">Pip · Campus Companion</p>
                    <p className="font-mono-tabular text-[11px] text-[var(--primary)]">
                      {live?.today_ist ?? "SRMIST KTR"} · {live?.day_order ? `Day Order ${live.day_order}` : live?.today_status === "holiday" ? "Holiday" : "Ready"}
                    </p>
                  </div>
                </div>
                <span className="rounded-full bg-[var(--accent-soft)] px-2.5 py-1 text-[10px] font-bold text-[var(--accent)]">
                  LIVE
                </span>
              </div>

              <div className="mt-4 space-y-2.5">
                <div className="flex items-center justify-between rounded-xl bg-[var(--surface-muted)] px-3.5 py-2.5 text-xs">
                  <span className="font-semibold">Academic Calendar</span>
                  <Badge tone="teal">{live?.database?.calendar_rows ? `${live.database.calendar_rows} days` : "2026–27"}</Badge>
                </div>
                <div className="flex items-center justify-between rounded-xl bg-[var(--surface-muted)] px-3.5 py-2.5 text-xs">
                  <span className="font-semibold">PYQ & Notes Library</span>
                  <Badge tone="green">Open in app</Badge>
                </div>
                <div className="flex items-center justify-between rounded-xl bg-[var(--surface-muted)] px-3.5 py-2.5 text-xs">
                  <span className="font-semibold">SRM Portal Sync</span>
                  <Badge tone="amber">Real-time</Badge>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-2.5 border-t border-[var(--border)] pt-4 text-center">
                <div className="rounded-xl bg-[var(--bg)] p-2.5">
                  <p className="font-mono-tabular text-lg font-extrabold text-[var(--primary)]">
                    {live?.database?.verified_events ?? "—"}
                  </p>
                  <p className="text-[11px] text-[var(--text-muted)]">Upcoming Events</p>
                </div>
                <div className="rounded-xl bg-[var(--bg)] p-2.5">
                  <p className="font-mono-tabular text-lg font-extrabold text-[var(--accent)]">
                    {live?.pyq_api?.indexed_courses ? live.pyq_api.indexed_courses.toLocaleString() : "—"}
                  </p>
                  <p className="text-[11px] text-[var(--text-muted)]">PYQ Courses</p>
                </div>
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      {/* Core Modules Grid */}
      <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
        <div className="mb-10 max-w-2xl">
          <p className="font-mono-tabular text-[11px] font-semibold uppercase tracking-widest text-[var(--primary)]">
            Built Around People First
          </p>
          <h2 className="mt-1 text-2xl font-extrabold tracking-tight sm:text-3xl">
            Everything you need to coordinate classes, clubs & teammates.
          </h2>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            {
              icon: CalendarClock,
              title: "Smart Scheduling",
              desc: "1:1, group, recurring & one-time links with QR codes, buffers, and automatic conflict protection.",
              href: "/scheduling",
            },
            {
              icon: Users,
              title: "Student Contacts",
              desc: "Profiles for teammates, faculty, friends & clubs with notes, meeting history, follow-ups & messaging.",
              href: "/contacts",
            },
            {
              icon: Compass,
              title: "Event Discovery",
              desc: "SRM KTR & Chennai hackathons, workshops, conferences and fests — refreshed daily.",
              href: "/discover",
            },
            {
              icon: GraduationCap,
              title: "Study & Academics",
              desc: "Live portal sync, day orders, semester notes, in-app past papers, GPA & attendance tools.",
              href: "/academics",
            },
          ].map((f, i) => {
            const Icon = f.icon;
            return (
              <motion.div
                key={f.title}
                initial={{ opacity: 0, y: 14 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.2 }}
                transition={{ delay: i * 0.06 }}
              >
                <Link
                  href={f.href}
                  className="flex h-full flex-col rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 transition-all hover:-translate-y-0.5 hover:border-[var(--primary)]/50 hover:shadow-md"
                >
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--primary-soft)] text-[var(--primary)]">
                    <Icon className="h-5 w-5" />
                  </div>
                  <h3 className="mt-4 text-base font-bold">{f.title}</h3>
                  <p className="mt-1.5 flex-1 text-sm text-[var(--text-muted)]">{f.desc}</p>
                </Link>
              </motion.div>
            );
          })}
        </div>
      </section>

      {/* Three-Agent Architecture Theatre */}
      <section className="mx-auto max-w-6xl px-4 pb-16 sm:px-6">
        <AgentTheatre />
      </section>

      {/* Download Banner */}
      <section className="mx-auto max-w-6xl px-4 pb-20 sm:px-6">
        <div className="flex flex-col items-start justify-between gap-6 rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-8 sm:flex-row sm:items-center">
          <div className="flex items-center gap-5">
            <PipAvatar mood="wave" theme="amber" size={72} />
            <div>
              <h2 className="text-xl font-extrabold tracking-tight sm:text-2xl">
                Take Pip to your phone & desktop
              </h2>
              <p className="mt-1 max-w-lg text-sm text-[var(--text-muted)]">
                Download the Android app for class reminders on the go, or the lightweight Windows desktop app with a floating companion pet right on your screen.
              </p>
            </div>
          </div>
          <Link href="/downloads" className="shrink-0">
            <Button size="lg" variant="accent" className="whitespace-nowrap">
              <Download className="h-4 w-4 shrink-0" />
              Open Download Hub
            </Button>
          </Link>
        </div>
      </section>
    </div>
  );
}
