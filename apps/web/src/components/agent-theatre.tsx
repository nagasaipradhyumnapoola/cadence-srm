"use client";

import React from "react";
import { motion } from "framer-motion";
import { Compass, GraduationCap, MessageSquareText, CheckCircle2, Radio } from "lucide-react";

const FEATURES = [
  {
    id: "event",
    name: "Campus & City Events",
    cadence: "Refreshed daily",
    icon: Compass,
    accent: "text-[var(--accent)] bg-[var(--accent-soft)]",
    detail: "Hackathons, workshops, fests, and tech meetups around SRM KTR and Chennai — organized in one place.",
  },
  {
    id: "academic",
    name: "Study & Schedule Companion",
    cadence: "Adapts to your courses",
    icon: GraduationCap,
    accent: "text-[var(--primary)] bg-[var(--primary-soft)]",
    detail: "Keeps track of your classes, marks, exams, and past papers — and suggests free study blocks around your day.",
  },
  {
    id: "rag",
    name: "Ask Pip Anything",
    cadence: "Instant campus answers",
    icon: MessageSquareText,
    accent: "text-emerald-600 bg-emerald-500/12 dark:text-emerald-300",
    detail: "Check tomorrow's day order, semester dates, upcoming fests, notes, and past papers in plain English.",
  },
];

export function AgentTheatre() {
  return (
    <div className="relative overflow-hidden rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-6 sm:p-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="font-mono-tabular text-[11px] font-semibold uppercase tracking-widest text-[var(--primary)]">
            Built-in Smart Assistance
          </p>
          <h2 className="mt-1 text-xl font-extrabold tracking-tight text-[var(--text)] sm:text-2xl">
            Quietly keeps your week on track.
          </h2>
        </div>
        <span className="inline-flex items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-1 text-xs font-semibold text-[var(--text)]">
          <Radio className="h-3.5 w-3.5 text-[var(--success)]" />
          Live updates across your devices
        </span>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        {FEATURES.map((item, idx) => {
          const Icon = item.icon;
          return (
            <motion.div
              key={item.id}
              initial={{ opacity: 0, y: 18 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.3 }}
              transition={{ type: "spring", stiffness: 260, damping: 24, delay: idx * 0.08 }}
              className="group relative rounded-2xl border border-[var(--border)] bg-[var(--bg)] p-5 transition-colors hover:border-[var(--primary)]/50"
            >
              <div className="flex items-center justify-between">
                <div className={`flex h-11 w-11 items-center justify-center rounded-xl ${item.accent}`}>
                  <Icon className="h-5 w-5" />
                </div>
                <motion.span
                  className="h-2 w-2 rounded-full bg-[var(--success)]"
                  animate={{ opacity: [0.4, 1, 0.4], scale: [0.9, 1.25, 0.9] }}
                  transition={{ duration: 2.2, repeat: Infinity, delay: idx * 0.4 }}
                />
              </div>
              <h3 className="mt-4 text-base font-bold text-[var(--text)]">{item.name}</h3>
              <p className="mt-0.5 font-mono-tabular text-[11px] font-medium text-[var(--primary)]">
                {item.cadence}
              </p>
              <p className="mt-2.5 text-sm leading-relaxed text-[var(--text-muted)]">{item.detail}</p>
              <div className="mt-4 flex items-center gap-1.5 text-[11px] font-semibold text-[var(--text-muted)]">
                <CheckCircle2 className="h-3.5 w-3.5 text-[var(--success)]" />
                Always grounded in your real schedule
              </div>
            </motion.div>
          );
        })}
      </div>
    </div>
  );
}
