"use client";

import React from "react";
import { motion } from "framer-motion";
import { Compass, GraduationCap, MessageSquareText, Database, CheckCircle2, Radio } from "lucide-react";

const AGENTS = [
  {
    id: "event",
    name: "Event Discovery Agent",
    cadence: "Runs daily · 17 sources",
    icon: Compass,
    accent: "text-[var(--accent)] bg-[var(--accent-soft)]",
    detail: "Monitors SRM DSA, Aaruush, GDG, IIT Madras, Devfolio & Unstop. Deduplicates and flags expired deadlines.",
  },
  {
    id: "academic",
    name: "Academic Intelligence Agent",
    cadence: "Daily audit · PYQ API live",
    icon: GraduationCap,
    accent: "text-[var(--primary)] bg-[var(--primary-soft)]",
    detail: "Evaluates attendance, marks, exams & PYQ coverage — proposes conflict-free study blocks directly on your calendar.",
  },
  {
    id: "rag",
    name: "SRM RAG Assistant",
    cadence: "On-demand · SQL + pgvector",
    icon: MessageSquareText,
    accent: "text-emerald-600 bg-emerald-500/12 dark:text-emerald-300",
    detail: "Combines exact Postgres day-order queries, full-text search, HNSW vector retrieval & FreeLLM structured tool calling.",
  },
];

export function AgentTheatre() {
  return (
    <div className="relative overflow-hidden rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-6 sm:p-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="font-mono-tabular text-[11px] font-semibold uppercase tracking-widest text-[var(--primary)]">
            Three-Agent Architecture
          </p>
          <h2 className="mt-1 text-xl font-extrabold tracking-tight text-[var(--text)] sm:text-2xl">
            Deterministic core. Bounded AI agents.
          </h2>
        </div>
        <span className="inline-flex items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-1 text-xs font-semibold text-[var(--text)]">
          <Radio className="h-3.5 w-3.5 animate-pulse text-[var(--success)]" />
          Scheduled via pg_cron · Zero idle loops
        </span>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        {AGENTS.map((agent, idx) => {
          const Icon = agent.icon;
          return (
            <motion.div
              key={agent.id}
              initial={{ opacity: 0, y: 18 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.3 }}
              transition={{ type: "spring", stiffness: 260, damping: 24, delay: idx * 0.08 }}
              className="group relative rounded-2xl border border-[var(--border)] bg-[var(--bg)] p-5 transition-colors hover:border-[var(--primary)]/50"
            >
              <div className="flex items-center justify-between">
                <div className={`flex h-11 w-11 items-center justify-center rounded-xl ${agent.accent}`}>
                  <Icon className="h-5 w-5" />
                </div>
                <motion.span
                  className="h-2 w-2 rounded-full bg-[var(--success)]"
                  animate={{ opacity: [0.4, 1, 0.4], scale: [0.9, 1.25, 0.9] }}
                  transition={{ duration: 2.2, repeat: Infinity, delay: idx * 0.4 }}
                />
              </div>
              <h3 className="mt-4 text-base font-bold text-[var(--text)]">{agent.name}</h3>
              <p className="mt-0.5 font-mono-tabular text-[11px] font-medium text-[var(--primary)]">
                {agent.cadence}
              </p>
              <p className="mt-2.5 text-sm leading-relaxed text-[var(--text-muted)]">{agent.detail}</p>
              <div className="mt-4 flex items-center gap-1.5 text-[11px] font-semibold text-[var(--text-muted)]">
                <CheckCircle2 className="h-3.5 w-3.5 text-[var(--success)]" />
                Typed tool calls & audit trace
              </div>
            </motion.div>
          );
        })}
      </div>

      {/* Animated data bus bar */}
      <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)]/60 px-4 py-3 text-xs">
        <div className="flex items-center gap-2 font-semibold text-[var(--text)]">
          <Database className="h-4 w-4 text-[var(--primary)]" />
          Supabase PostgreSQL 17 · RLS + pgvector HNSW + SKIP LOCKED queue + btree_gist atomic locks
        </div>
        <span className="font-mono-tabular text-[11px] text-[var(--text-muted)]">ap-south-1 (Mumbai)</span>
      </div>
    </div>
  );
}
