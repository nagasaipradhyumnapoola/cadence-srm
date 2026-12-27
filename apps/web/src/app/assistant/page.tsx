"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowUp, ExternalLink, History, Plus, RotateCcw, Square } from "lucide-react";
import { Sun } from "@/components/brand";
import { AppShell } from "@/components/app-shell";
import { InBrowser } from "@/components/in-browser";
import { Markdown } from "@/components/markdown";
import { useApp } from "@/components/providers";
import { Button, Modal, PageHeader, Skeleton } from "@/components/ui";
import { paletteHue } from "@/lib/hue";
import { createClient } from "@/lib/supabase/client";
import { cn, formatIstDateTime } from "@/lib/utils";

interface Source {
  title: string;
  url: string | null;
}

interface Message {
  id: string;
  role: "user" | "assistant";
  content: string;
  sources?: Source[];
  failed?: boolean;
}

const SUGGESTIONS = [
  "What semester am I in?",
  "When are the semester results coming?",
  "What is tomorrow's day order?",
  "How many classes can I miss?",
  "Find DBMS unit 3 notes",
  "Which hackathons are coming up in Chennai?",
];
const MAX_LENGTH = 2000;

export default function AssistantPage() {
  return (
    <AppShell allowGuest>
      {/* Drawn once the browser knows who is signed in, since the page differs for guests. */}
      <InBrowser>
        <Suspense fallback={<Skeleton className="h-64" />}>
          <Assistant />
        </Suspense>
      </InBrowser>
    </AppShell>
  );
}

function Assistant() {
  const { user } = useApp();
  const supabase = useMemo(() => createClient(), []);
  const router = useRouter();
  const asked = useSearchParams().get("q");
  const [threadId, setThreadId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [step, setStep] = useState<string | null>(null);
  const [threads, setThreads] = useState<Array<{ id: string; title: string; updated_at: string }> | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const running = useRef<AbortController | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const busy = step !== null;

  const ask = useCallback(
    async (text: string, thread: string | null) => {
      const question = text.trim();
      if (!question || running.current) return;
      const control = new AbortController();
      running.current = control;
      setInput("");
      setStep("Thinking");
      setMessages((prev) => [...prev.filter((m) => !m.failed), { id: crypto.randomUUID(), role: "user", content: question }]);
      const reply = (m: Omit<Message, "id" | "role">) => setMessages((prev) => [...prev, { id: crypto.randomUUID(), role: "assistant", ...m }]);
      try {
        const res = await fetch("/api/v1/agents/rag", {
          method: "POST",
          signal: control.signal,
          headers: { "Content-Type": "application/json", Accept: "application/x-ndjson" },
          body: JSON.stringify({ message: question, ...(thread ? { thread_id: thread } : {}) }),
        });
        if (!res.ok || !res.body) {
          const json = await res.json().catch(() => null);
          reply({ content: json?.error ?? "That did not work. Try again.", failed: true });
          return;
        }
        const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
        let rest = "";
        let answered = false;
        for (;;) {
          const { done, value } = await reader.read();
          rest += value ?? "";
          const lines = rest.split("\n");
          rest = done ? "" : (lines.pop() ?? "");
          for (const line of lines) {
            if (!line.trim()) continue;
            const event = JSON.parse(line);
            if (event.type === "step") setStep(event.label);
            else {
              answered = true;
              if (event.type === "error") reply({ content: event.error, failed: true });
              else {
                reply({ content: event.answer, sources: event.sources ?? [] });
                if (event.thread_id) setThreadId(event.thread_id);
              }
            }
          }
          if (done) break;
        }
        if (!answered) reply({ content: "The answer was cut off. Try again.", failed: true });
      } catch {
        if (!control.signal.aborted) reply({ content: "No connection. Check your internet and try again.", failed: true });
      } finally {
        if (running.current === control) {
          running.current = null;
          setStep(null);
        }
      }
    },
    []
  );

  useEffect(() => {
    if (!asked) return;
    router.replace("/assistant", { scroll: false });
    void ask(asked, null);
  }, [asked, ask, router]);

  useEffect(() => {
    if (messages.length) endRef.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [messages.length, busy]);

  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [input]);

  function stop() {
    running.current?.abort();
    running.current = null;
    setStep(null);
  }

  function startNew() {
    stop();
    setMessages([]);
    setThreadId(null);
    inputRef.current?.focus();
  }

  async function openHistory() {
    setHistoryOpen(true);
    const { data } = await supabase.from("assistant_threads").select("id,title,updated_at").eq("user_id", user!.id).order("updated_at", { ascending: false }).limit(30);
    setThreads((data ?? []) as Array<{ id: string; title: string; updated_at: string }>);
  }

  async function openThread(id: string) {
    stop();
    setHistoryOpen(false);
    const { data } = await supabase.from("assistant_messages").select("id,role,content,sources").eq("thread_id", id).in("role", ["user", "assistant"]).order("created_at").limit(200);
    setMessages((data ?? []) as Message[]);
    setThreadId(id);
  }

  const lastQuestion = messages.findLast((m) => m.role === "user")?.content;

  return (
    <div className="flex min-h-[calc(100dvh-12.5rem)] mx-auto w-full max-w-4xl flex-col md:min-h-[calc(100dvh-10rem)]">
      <PageHeader
        title="Ask"
        subtitle={messages.length ? undefined : "Answers from your timetable, the SRM calendar, the library and the web."}
        actions={
          <>
            {user && (
              <Button variant="ghost" size="sm" onClick={() => void openHistory()}>
                <History className="size-4" /> Past chats
              </Button>
            )}
            {messages.length > 0 && (
              <Button variant="outline" size="sm" onClick={startNew}>
                <Plus className="size-4" /> New chat
              </Button>
            )}
          </>
        }
      />

      {messages.length === 0 && !busy ? (
        <>
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {SUGGESTIONS.map((s, i) => (
            <li key={s}>
              <button type="button" style={paletteHue(i)} onClick={() => void ask(s, null)} className="press tint flex h-full min-h-20 w-full cursor-pointer flex-col justify-end rounded-2xl p-4 text-left leading-snug font-semibold hover:brightness-115">
                {s}
              </button>
            </li>
          ))}
        </ul>
        <p className="mt-5 text-sm leading-relaxed text-muted-foreground">
          Free AI may learn from what you type, so leave out private details.
        </p>
        </>
      ) : (
        <div role="log" aria-label="Conversation" className="flex flex-col gap-7">
          {messages.map((m) =>
            m.role === "user" ? (
              <p key={m.id} className="ml-auto w-fit max-w-[85%] whitespace-pre-wrap break-words rounded-3xl rounded-br-md bg-primary px-5 py-3 leading-relaxed text-primary-foreground">
                {m.content}
              </p>
            ) : (
              <div key={m.id} className="leading-[1.75]">
                {m.failed ? <p role="alert" className="font-semibold text-destructive">{m.content}</p> : <Markdown text={m.content} />}
                {m.failed && lastQuestion && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="mt-2"
                    onClick={() => {
                      setMessages((prev) => prev.slice(0, prev.findLastIndex((x) => x.role === "user")));
                      void ask(lastQuestion, threadId);
                    }}
                  >
                    <RotateCcw className="size-4" /> Try again
                  </Button>
                )}
                <Sources sources={m.sources ?? []} />
              </div>
            )
          )}
          {busy && (
            <p role="status" className="flex items-center gap-3 text-muted-foreground">
              <Sun className="sun-turning-fast size-7" /> {step}
            </p>
          )}
        </div>
      )}
      <div ref={endRef} className={cn("shrink-0 scroll-mb-40", messages.length ? "h-28" : "h-6")} />

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void ask(input, threadId);
        }}
        className="sticky bottom-[calc(5rem+env(safe-area-inset-bottom))] z-40 mt-auto flex items-end gap-2 rounded-[1.75rem] border border-transparent bg-muted p-1.5 focus-within:border-primary md:bottom-5"
      >
        <textarea
          ref={inputRef}
          data-slot="ask-input"
          rows={1}
          aria-label="Your question"
          placeholder="Ask anything"
          maxLength={MAX_LENGTH}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void ask(input, threadId);
            }
          }}
          className="min-h-11 flex-1 resize-none bg-transparent px-4 py-2.5 text-base text-foreground outline-none placeholder:text-muted-foreground"
        />
        {busy ? (
          <Button size="icon" variant="secondary" aria-label="Stop" onClick={stop}><Square className="size-4 fill-current" /></Button>
        ) : (
          <Button type="submit" size="icon" aria-label="Send" disabled={!input.trim()}><ArrowUp className="size-5" /></Button>
        )}
      </form>

      <Modal open={historyOpen} onClose={() => setHistoryOpen(false)} title="Past chats">
        {!threads ? (
          <Skeleton className="h-32" />
        ) : threads.length === 0 ? (
          <p className="text-sm text-muted-foreground">No chats yet.</p>
        ) : (
          <ul className="-mx-2">
            {threads.map((t) => (
              <li key={t.id}>
                <button type="button" onClick={() => void openThread(t.id)} className="w-full cursor-pointer rounded-xl px-3 py-2.5 text-left hover:bg-muted">
                  <span className="block truncate leading-snug">{t.title}</span>
                  <span className="text-sm text-muted-foreground">{formatIstDateTime(t.updated_at)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Modal>
    </div>
  );
}

function Sources({ sources }: { sources: Source[] }) {
  const linked = sources.filter((s): s is { title: string; url: string } => Boolean(s.url && /^(https?:\/\/|\/(?![/\\]))/.test(s.url)));
  if (!linked.length) return null;
  const style = "inline-flex min-h-9 max-w-full items-center gap-1.5 rounded-full bg-foreground/[0.07] px-3 text-sm text-muted-foreground hover:bg-foreground/[0.12] hover:text-foreground";
  return (
    <ul aria-label="Sources" className="mt-3 flex flex-wrap gap-2">
      {linked.map((s) => (
        <li key={s.url} className="max-w-full">
          {s.url.startsWith("/") ? (
            <Link href={s.url} className={style}><span className="truncate">{s.title}</span></Link>
          ) : (
            <a href={s.url} target="_blank" rel="noopener noreferrer" className={style}>
              <span className="truncate">{s.title}</span> <ExternalLink className="size-3 shrink-0" />
            </a>
          )}
        </li>
      ))}
    </ul>
  );
}
