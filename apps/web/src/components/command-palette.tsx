"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckSquare, FileText, NotebookPen, Sparkles, Timer, type LucideIcon } from "lucide-react";
import { Command, CommandDialog, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { ASK_AREA, MENU_PAGES, NAV_AREAS } from "@/lib/nav";
import type { LibraryHit, LibrarySubjectSummary } from "@/lib/study-library-types";

interface Item {
  id: string;
  label: string;
  detail?: string;
  icon: LucideIcon;
  keywords?: string;
  href: string;
}

const ACTIONS: Item[] = [
  { id: "ask-page", label: "Ask Cadence", icon: Sparkles, keywords: ASK_AREA.pages[0].keywords, href: "/assistant" },
  { id: "new-task", label: "Add a task", icon: CheckSquare, keywords: "new todo", href: "/tasks?new=1" },
  { id: "new-note", label: "Write a note", icon: NotebookPen, keywords: "new", href: "/notes?new=1" },
  { id: "focus", label: "Start a focus session", icon: Timer, keywords: "pomodoro timer", href: "/focus" },
];

const PAGES: Item[] = [
  ...NAV_AREAS.filter((a) => a !== ASK_AREA).flatMap((a) => a.pages.map((p) => ({ ...p, id: p.href, detail: a.label === p.label ? undefined : a.label }))),
  ...MENU_PAGES.map((p) => ({ ...p, id: p.href })),
];

/** Finds pages, subjects and files, starts new things, and hands any question to the assistant. */
export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<{ subjects: LibrarySubjectSummary[]; items: LibraryHit[] }>({ subjects: [], items: [] });
  const [picked, setPicked] = useState("");
  const q = query.trim().toLowerCase();

  useEffect(() => {
    if (open) setQuery("");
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

  const groups = useMemo(() => {
    const words = q.split(/\s+/).filter(Boolean);
    const match = (list: Item[]) => list.filter((c) => words.every((w) => `${c.label} ${c.detail ?? ""} ${c.keywords ?? ""}`.toLowerCase().includes(w)));
    const all: Array<{ title: string; items: Item[] }> = [
      { title: "Do", items: match(ACTIONS) },
      { title: "Go to", items: q ? match(PAGES).slice(0, 6) : PAGES },
      {
        title: "Subjects",
        items: found.subjects.map((s) => ({ id: `s-${s.slug}`, label: s.name, detail: `${s.notes} ${s.notes === 1 ? "note" : "notes"}, ${s.papers} ${s.papers === 1 ? "paper" : "papers"}`, icon: NAV_AREAS[1].icon, href: `/study?subject=${s.slug}` })),
      },
      {
        title: "Files",
        items: found.items.map((i) => ({ id: `i-${i.slug}-${i.key}`, label: i.name, detail: i.subject, icon: FileText, href: `/study?subject=${i.slug}&open=${encodeURIComponent(i.key)}` })),
      },
    ];
    if (q) all.push({ title: "Ask", items: [{ id: "ask", label: `Ask Cadence: ${query.trim()}`, icon: Sparkles, href: `/assistant?q=${encodeURIComponent(query.trim())}` }] });
    return all.filter((g) => g.items.length);
  }, [q, query, found]);

  // Library answers arrive after the pages. Until someone moves the highlight, it belongs on the first result,
  // so that Enter opens the subject instead of asking about it.
  const first = groups[0]?.items[0]?.id ?? "";
  useEffect(() => setPicked(""), [q]);
  const known = picked !== "ask" && groups.some((g) => g.items.some((i) => i.id === picked));
  const moved = picked === "ask" && found.subjects.length + found.items.length > 0;

  return (
    <CommandDialog open={open} onOpenChange={(next) => !next && onClose()} title="Search Cadence" description="Search pages, subjects, notes and papers, or ask a question.">
      {/* The library already ranks its answers, so the list is shown in the order given. */}
      <Command shouldFilter={false} label="Search Cadence" value={known || moved ? picked : first} onValueChange={setPicked}>
        <CommandInput value={query} onValueChange={setQuery} placeholder="Search, or ask anything" aria-label="Search pages, subjects, notes and papers" />
        <CommandList>
          {groups.map((g) => (
            <CommandGroup key={g.title} heading={g.title}>
              {g.items.map((c) => (
                <CommandItem
                  key={c.id}
                  value={c.id}
                  onSelect={() => {
                    onClose();
                    router.push(c.href);
                  }}
                >
                  <c.icon />
                  <span className="min-w-0 flex-1 truncate">{c.label}</span>
                  {c.detail && <span className="max-w-[45%] shrink-0 truncate text-xs text-muted-foreground">{c.detail}</span>}
                </CommandItem>
              ))}
            </CommandGroup>
          ))}
        </CommandList>
      </Command>
    </CommandDialog>
  );
}
