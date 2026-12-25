"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { FileText, Moon, Plus, Search, Sparkles, Sun, type LucideIcon } from "lucide-react";
import { MENU_PAGES, NAV_AREAS } from "@/lib/nav";
import { useApp } from "@/components/providers";
import { cn } from "@/lib/utils";
import type { LibraryHit, LibrarySubjectSummary } from "@/lib/study-library-types";

interface Command {
  id: string;
  group: string;
  label: string;
  detail?: string;
  icon: LucideIcon;
  keywords?: string;
  run: () => void;
}

export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const { theme, toggleTheme } = useApp();
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(0);
  const [found, setFound] = useState<{ subjects: LibrarySubjectSummary[]; items: LibraryHit[] }>({ subjects: [], items: [] });
  const listRef = useRef<HTMLDivElement>(null);
  const q = query.trim().toLowerCase();

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setSelected(0);
    const returnTo = document.activeElement as HTMLElement | null;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = "";
      returnTo?.focus?.();
    };
  }, [open]);

  useEffect(() => {
    if (!open || q.length < 2) {
      setFound({ subjects: [], items: [] });
      return;
    }
    const abort = new AbortController();
    const timer = setTimeout(() => {
      fetch(`/api/v1/library?q=${encodeURIComponent(q)}&limit=6`, { signal: abort.signal })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => d && setFound({ subjects: (d.subjects ?? []).slice(0, 5), items: d.items ?? [] }))
        .catch(() => {});
    }, 180);
    return () => {
      clearTimeout(timer);
      abort.abort();
    };
  }, [open, q]);

  const commands = useMemo<Command[]>(() => {
    const go = (href: string) => () => router.push(href);
    const fixed: Command[] = [
      ...NAV_AREAS.flatMap((a) => a.pages.map((p) => ({ ...p, detail: a.label === p.label ? undefined : a.label }))),
      ...MENU_PAGES.map((p) => ({ ...p, detail: undefined })),
    ].map((p) => ({ id: p.href, group: "Go to", label: p.label, detail: p.detail, icon: p.icon, keywords: p.keywords, run: go(p.href) }));
    const actions: Command[] = [
      { id: "new-task", group: "Do", label: "Add a task", icon: Plus, keywords: "new todo", run: go("/tasks?new=1") },
      { id: "new-note", group: "Do", label: "Write a note", icon: Plus, keywords: "new", run: go("/notes?new=1") },
      {
        id: "theme",
        group: "Do",
        label: theme === "dark" ? "Use light theme" : "Use dark theme",
        icon: theme === "dark" ? Sun : Moon,
        keywords: "color mode",
        run: toggleTheme,
      },
    ];
    const words = q.split(/\s+/).filter(Boolean);
    const matches = [...fixed, ...actions].filter((c) => {
      const text = `${c.label} ${c.detail ?? ""} ${c.keywords ?? ""}`.toLowerCase();
      return words.every((w) => text.includes(w));
    });
    if (!q) return matches;
    return [
      ...matches.slice(0, 6),
      ...found.subjects.map((s) => ({
        id: `s-${s.slug}`,
        group: "Subjects",
        label: s.name,
        detail: `${s.notes} notes, ${s.papers} papers`,
        icon: NAV_AREAS[1].icon,
        run: go(`/study?subject=${s.slug}`),
      })),
      ...found.items.map((i) => ({
        id: `i-${i.key}`,
        group: "Files",
        label: i.name,
        detail: i.subject,
        icon: FileText,
        run: go(`/study?subject=${i.slug}&open=${encodeURIComponent(i.key)}`),
      })),
      {
        id: "ask",
        group: "Ask",
        label: `Ask Cadence: ${query.trim()}`,
        icon: Sparkles,
        run: go(`/assistant?q=${encodeURIComponent(query.trim())}`),
      },
    ];
  }, [q, query, found, router, theme, toggleTheme]);

  useEffect(() => setSelected(0), [q]);
  const current = Math.min(selected, Math.max(commands.length - 1, 0));

  useEffect(() => {
    listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [current]);

  function choose(command?: Command) {
    if (!command) return;
    onClose();
    command.run();
  }

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[85] flex justify-center px-3 pt-[max(12px,env(safe-area-inset-top))] sm:pt-[12dvh]" role="dialog" aria-modal="true" aria-label="Search Cadence">
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} className="absolute inset-0 bg-black/45" />
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.15 }}
            className="relative z-10 flex h-fit max-h-[70dvh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-2xl"
          >
            <div className="flex items-center gap-2 border-b border-[var(--border)] px-4">
              <Search className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
              <input
                autoFocus
                role="combobox"
                aria-expanded="true"
                aria-controls="palette-list"
                aria-activedescendant={commands[current] ? `cmd-${current}` : undefined}
                aria-label="Search pages, subjects, notes and papers"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "ArrowDown") {
                    e.preventDefault();
                    setSelected((current + 1) % Math.max(commands.length, 1));
                  } else if (e.key === "ArrowUp") {
                    e.preventDefault();
                    setSelected((current - 1 + commands.length) % Math.max(commands.length, 1));
                  } else if (e.key === "Enter") {
                    e.preventDefault();
                    choose(commands[current]);
                  } else if (e.key === "Escape") {
                    onClose();
                  } else if (e.key === "Tab") {
                    e.preventDefault();
                  }
                }}
                placeholder="Search pages, subjects, notes, papers"
                className="h-13 min-w-0 flex-1 bg-transparent text-sm text-[var(--text)] outline-none placeholder:text-[var(--text-muted)]"
              />
              <button type="button" onClick={onClose} className="cursor-pointer rounded-lg px-2 py-2 text-xs font-semibold text-[var(--text-muted)] hover:text-[var(--text)]">
                Close
              </button>
            </div>
            <div ref={listRef} id="palette-list" role="listbox" aria-label="Results" className="overflow-y-auto p-2">
              {commands.map((c, i) => (
                <React.Fragment key={c.id}>
                  {commands[i - 1]?.group !== c.group && (
                    <p className="px-3 pb-1 pt-2 text-xs font-semibold text-[var(--text-muted)]">{c.group}</p>
                  )}
                  <div
                    id={`cmd-${i}`}
                    role="option"
                    aria-selected={i === current}
                    onMouseMove={() => setSelected(i)}
                    onClick={() => choose(c)}
                    className={cn(
                      "flex min-h-11 cursor-pointer items-center gap-3 rounded-xl px-3 py-2 text-sm",
                      i === current ? "bg-[var(--primary-soft)] text-[var(--text)]" : "text-[var(--text)]"
                    )}
                  >
                    <c.icon className="h-4 w-4 shrink-0 text-[var(--primary)]" />
                    <span className="min-w-0 flex-1 truncate font-medium">{c.label}</span>
                    {c.detail && <span className="max-w-[45%] shrink-0 truncate text-xs text-[var(--text-muted)]">{c.detail}</span>}
                  </div>
                </React.Fragment>
              ))}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
