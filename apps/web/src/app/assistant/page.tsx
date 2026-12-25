"use client";

import React, { useState } from "react";
import { Send, Sparkles, ExternalLink, Wrench } from "lucide-react";
import { motion } from "framer-motion";
import { AppShell } from "@/components/app-shell";
import { useApp } from "@/components/providers";
import { Button, Card, Badge, Input, PageHeader } from "@/components/ui";
import { PipAvatar } from "@/components/pip-pet";

interface Msg {
  id: string;
  role: "user" | "assistant";
  content: string;
  sources?: Array<{ title: string; url: string | null; type: string; verified_at: string }>;
  tool_calls?: Array<{ name: string; args: Record<string, unknown> }>;
  used_fallback?: boolean;
  model?: string | null;
}

const QUICK_PROMPTS = [
  "What is tomorrow's day order?",
  "When does the even semester start?",
  "Which hackathons are happening in Chennai?",
  "What changed between gocal_rows.csv and Academia?",
];

export default function AssistantPage() {
  const { profile } = useApp();
  const [threadId, setThreadId] = useState<string | undefined>();
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [messages, setMessages] = useState<Msg[]>([
    {
      id: "welcome",
      role: "assistant",
      content:
        "Hey! I'm **Pip**, your live SRM RAG assistant. Ask me about verified day orders, semester start dates, Chennai hackathons, PYQs, or your schedule — I combine exact PostgreSQL queries, hybrid `pgvector` search, and structured LLM tool calling.",
    },
  ]);

  async function ask(text: string) {
    const clean = text.trim();
    if (!clean || busy) return;
    setInput("");
    const userMsg: Msg = { id: `u-${Date.now()}`, role: "user", content: clean };
    setMessages((prev) => [...prev, userMsg]);
    setBusy(true);
    try {
      const res = await fetch("/api/v1/agents/rag", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: clean, thread_id: threadId }),
      });
      const json = await res.json();
      if (json.thread_id) setThreadId(json.thread_id);
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: "assistant",
          content: json.answer || json.error || "Unable to respond right now.",
          sources: json.sources ?? [],
          tool_calls: json.tool_calls ?? [],
          used_fallback: json.used_fallback,
          model: json.model,
        },
      ]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppShell>
      <PageHeader
        eyebrow="Phase 6 · AI Agent 3"
        title="Live SRM RAG Assistant"
        subtitle="Hybrid SQL + PostgreSQL FTS + pgvector retrieval paired with your FreeLLM structured tool-calling endpoint."
      />

      <div className="mb-4 flex flex-wrap gap-2">
        {QUICK_PROMPTS.map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => void ask(p)}
            className="cursor-pointer rounded-full border border-[var(--border)] bg-[var(--surface)] px-3.5 py-1.5 text-xs font-semibold text-[var(--text)] transition-colors hover:border-[var(--primary)] hover:text-[var(--primary)]"
          >
            {p}
          </button>
        ))}
      </div>

      <Card className="flex h-[58dvh] flex-col p-4">
        <div className="flex-1 space-y-4 overflow-y-auto pr-1">
          {messages.map((m) => (
            <motion.div
              key={m.id}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className={`flex gap-3 ${m.role === "user" ? "justify-end" : "justify-start"}`}
            >
              {m.role === "assistant" && (
                <PipAvatar mood={busy ? "thinking" : "happy"} theme={profile?.pet_theme || "teal"} size={36} className="shrink-0" />
              )}
              <div
                className={`max-w-[82%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                  m.role === "user"
                    ? "bg-[var(--primary)] text-white dark:text-[#042f2e]"
                    : "border border-[var(--border)] bg-[var(--bg)] text-[var(--text)]"
                }`}
              >
                <p className="whitespace-pre-wrap">{m.content}</p>

                {m.tool_calls && m.tool_calls.length > 0 && (
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {m.tool_calls.map((tc, i) => (
                      <Badge key={i} tone="teal">
                        <Wrench className="h-3 w-3" /> {tc.name}
                      </Badge>
                    ))}
                  </div>
                )}

                {m.model && (
                  <p className="mt-2 font-mono-tabular text-[10px] text-[var(--text-muted)]">
                    Model: {m.model} {m.used_fallback ? "· SQL/RAG fallback" : "· Live LLM"}
                  </p>
                )}

                {m.sources && m.sources.length > 0 && (
                  <div className="mt-3 space-y-1 border-t border-[var(--border)] pt-2">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                      Verified Sources
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {m.sources.map((s, idx) => (
                        <a
                          key={idx}
                          href={s.url || "#"}
                          target={s.url ? "_blank" : undefined}
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 rounded-full bg-[var(--surface-muted)] px-2.5 py-0.5 text-[10px] font-medium text-[var(--text)] hover:text-[var(--primary)]"
                        >
                          {s.title}
                          {s.url && <ExternalLink className="h-2.5 w-2.5" />}
                        </a>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </motion.div>
          ))}

          {busy && (
            <div className="flex items-center gap-3 text-xs text-[var(--text-muted)]">
              <PipAvatar mood="thinking" size={34} />
              <span className="flex items-center gap-1.5"><Sparkles className="h-3.5 w-3.5 animate-spin text-[var(--primary)]" /> Querying SQL, pgvector & LLM tools...</span>
            </div>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void ask(input);
          }}
          className="mt-4 flex gap-2 border-t border-[var(--border)] pt-3"
        >
          <Input
            placeholder="Ask about day orders, exams, hackathons, attendance, or scheduling..."
            value={input}
            onChange={(e) => setInput(e.target.value)}
          />
          <Button type="submit" disabled={busy || !input.trim()}>
            <Send className="h-4 w-4" /> Send
          </Button>
        </form>
      </Card>
    </AppShell>
  );
}
