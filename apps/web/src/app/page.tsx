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
  pyq_api?: { ok: boolean };
  llm?: { reachable: boolean; modelCount?: number };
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
                Live Day Order · {live?.day_order ? `DO ${live.day_order}` : live?.today_status === "holiday" ? "Holiday" : "2026–27 Verified"}
              </Badge>
              <Badge tone="neutral">
                {live?.database?.calendar_rows ?? 365} dates synced
              </Badge>
              <Badge tone="green">
                PYQ API {live?.pyq_api?.ok ? "Online" : "Ready"}
              </Badge>
            </div>

            <h1 className="text-balance text-4xl font-extrabold leading-[1.08] tracking-tight sm:text-5xl lg:text-6xl">
              Sync people, <span className="text-[var(--primary)]">day orders</span>, and campus life.
            </h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-[var(--text-muted)] sm:text-lg">
              Meet <strong>Cadence</strong> — a student-first scheduling, contacts, and availability platform built for SRMIST Kattankulathur. Share smart booking links that respect your classes, coordinate teammates, and bring <strong>Pip</strong> everywhere on Web, Android APK, and Windows desktop.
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
                  Download APK & Desktop Pet
                </Button>
              </Link>
            </div>

            <div className="mt-6 flex flex-wrap items-center gap-5 text-xs font-medium text-[var(--text-muted)]">
              <span className="flex items-center gap-1.5">
                <Smartphone className="h-4 w-4 text-[var(--primary)]" /> Native Android APK
              </span>
              <span className="flex items-center gap-1.5">
                <Monitor className="h-4 w-4 text-[var(--accent)]" /> Windows .exe + Floating Pet
              </span>
              <span className="flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 text-[var(--success)]" /> Atomic DB double-booking lock
              </span>
            </div>
          </motion.div>

          {/* Interactive Hero Preview Card featuring Pip */}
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
                      {live?.today_ist ?? "Asia/Kolkata"} · {live?.day_order ? `Day Order ${live.day_order}` : "Ready"}
                    </p>
                  </div>
                </div>
                <span className="rounded-full bg-[var(--accent-soft)] px-2.5 py-1 text-[10px] font-bold text-[var(--accent)]">
                  LIVE
                </span>
              </div>

              <div className="mt-4 space-y-2.5">
                <div className="flex items-center justify-between rounded-xl bg-[var(--surface-muted)] px-3.5 py-2.5 text-xs">
                  <span className="font-semibold">15 Min Campus Sync</span>
                  <Badge tone="green">Free 5:00 PM</Badge>
                </div>
                <div className="flex items-center justify-between rounded-xl bg-[var(--surface-muted)] px-3.5 py-2.5 text-xs">
                  <span className="font-semibold">Morning Class Slot</span>
                  <Badge tone="amber">Busy · Academic</Badge>
                </div>
                <div className="unknown-hatch flex items-center justify-between rounded-xl border border-dashed border-[var(--unknown)]/50 px-3.5 py-2.5 text-xs">
                  <span className="font-semibold text-[var(--text-muted)]">Unverified Section Hour</span>
                  <Badge tone="unknown">Unknown</Badge>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-2.5 border-t border-[var(--border)] pt-4 text-center">
                <div className="rounded-xl bg-[var(--bg)] p-2.5">
                  <p className="font-mono-tabular text-lg font-extrabold text-[var(--primary)]">
                    {live?.database?.verified_events ?? 11}
                  </p>
                  <p className="text-[11px] text-[var(--text-muted)]">Verified Events</p>
                </div>
                <div className="rounded-xl bg-[var(--bg)] p-2.5">
                  <p className="font-mono-tabular text-lg font-extrabold text-[var(--accent)]">17</p>
                  <p className="text-[11px] text-[var(--text-muted)]">Live Sources</p>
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
              desc: "1:1, group, recurring & one-time links with QR codes, buffers, notice limits & atomic DB double-booking protection.",
              href: "/scheduling",
            },
            {
              icon: Users,
              title: "Student Contacts",
              desc: "Profiles for teammates, faculty, friends & clubs with notes, meeting history, follow-up reminders & in-app messaging.",
              href: "/contacts",
            },
            {
              icon: Compass,
              title: "Event Discovery",
              desc: "Verified SRM KTR & Chennai hackathons, workshops and fests from 17 official & community sources — updated daily.",
              href: "/discover",
            },
            {
              icon: GraduationCap,
              title: "Academic Intelligence",
              desc: "Reconciled 2026–27 day orders, live SRM PYQ topic coverage, attendance watch & study-session proposals.",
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
                Download the native Android APK for local class alerts, or the lightweight Windows .exe featuring an always-on-top draggable desktop pet with global quick-ask.
              </p>
            </div>
          </div>
          <Link href="/downloads">
            <Button size="lg" variant="accent">
              <Download className="h-4 w-4" />
              Open Download Hub
            </Button>
          </Link>
        </div>
      </section>
    </div>
  );
}
