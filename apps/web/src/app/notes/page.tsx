"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, NotebookPen, Pin, Plus, Trash2 } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { Button, Chips, EmptyState, Input, Modal, PageHeader, Skeleton } from "@/components/ui";
import { newRow, usePersonalRows, type NoteRow } from "@/lib/personal-rows";
import { hue } from "@/lib/hue";
import { cn, formatDay, istDate } from "@/lib/utils";

export default function NotesPage() {
  return (
    <AppShell>
      <Suspense fallback={<Skeleton className="h-64" />}>
        <Notes />
      </Suspense>
    </AppShell>
  );
}

const ALL = "all notes";
const nameOf = (n: Pick<NoteRow, "title" | "body">) => n.title.trim() || n.body.trim().split("\n")[0].slice(0, 80) || "Untitled";

function Notes() {
  const router = useRouter();
  const params = useSearchParams();
  const { rows, loading, onDevice, save, remove } = usePersonalRows<NoteRow>("student_notes");
  const [query, setQuery] = useState("");
  const [subject, setSubject] = useState<string | null>(null);
  const [draft, setDraft] = useState<NoteRow | null>(null);
  const [deleting, setDeleting] = useState<NoteRow | null>(null);
  const openId = params.get("note");
  const wantsNew = params.get("new");

  const open = useCallback(
    (id: string | null) => {
      if (id) router.push(`/notes?note=${id}`, { scroll: false });
      else router.replace("/notes", { scroll: false });
    },
    [router]
  );

  const create = useCallback(() => {
    const row = newRow();
    setDraft({ ...row, title: "", body: "", subject: params.get("subject") ?? subject, pinned: false, updated_at: row.created_at });
    router.replace(`/notes?note=${row.id}`, { scroll: false });
  }, [params, subject, router]);

  useEffect(() => {
    if (wantsNew) create();
    // Only when the link asks for a new note.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantsNew]);

  const sorted = useMemo(() => [...rows].sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updated_at.localeCompare(a.updated_at)), [rows]);
  const subjects = useMemo(() => [...new Set(rows.map((r) => r.subject).filter((s): s is string => Boolean(s)))].sort(), [rows]);
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = sorted.filter((n) => (!subject || n.subject === subject) && words.every((w) => `${n.title} ${n.body} ${n.subject ?? ""}`.toLowerCase().includes(w)));
  const current = rows.find((r) => r.id === openId) ?? (draft?.id === openId ? draft : null);

  return (
    <>
      <div className={cn(current && "hidden md:block")}>
        <PageHeader title="My notes" actions={<Button onClick={create}><Plus className="size-4" /> New note</Button>} />
      </div>
      {onDevice && <p className="mb-3 text-sm text-muted-foreground">Saved on this device for now. Notes move to your account when the server is reachable.</p>}
      {loading ? (
        <Skeleton className="h-64" />
      ) : rows.length === 0 && !current ? (
        <EmptyState icon={<NotebookPen className="size-5" />} title="No notes yet" description="Write what the teacher said would come, formulas, or a doubt to ask." action={<Button onClick={create}>Write a note</Button>} />
      ) : (
        <div className={cn("grid gap-5", current && "md:grid-cols-[minmax(0,15rem)_minmax(0,1fr)] lg:grid-cols-[minmax(0,19rem)_minmax(0,1fr)]")}>
          <div className={cn(current && "hidden md:block")}>
            <Input type="search" aria-label="Search notes" placeholder="Search notes" value={query} onChange={(e) => setQuery(e.target.value)} />
            {subjects.length > 0 && (
              <Chips
                label="Subject"
                className="mt-3"
                value={subject ?? ALL}
                onChange={(v) => setSubject(v === ALL ? null : v)}
                options={[{ value: ALL, label: "All" }, ...subjects.map((s) => ({ value: s, label: <span className="max-w-56 truncate">{s}</span> }))]}
              />
            )}
            <ul className={cn("mt-4 grid gap-3", !current && "grid-cols-2 md:grid-cols-3 lg:grid-cols-4")}>
              {shown.map((n) => (
                <li key={n.id}>
                  <button type="button" onClick={() => open(n.id)} aria-current={n.id === openId ? "true" : undefined} style={hue(n.subject)} className={cn("press flex w-full cursor-pointer flex-col rounded-2xl border p-4 text-left hover:border-hue/60", !current && "h-full min-h-44", n.subject ? "tint" : "border-border bg-card", n.id === openId && "border-hue")}>
                    <span className="flex items-center gap-1.5 leading-snug">
                      {n.pinned && <Pin className="size-3.5 shrink-0 fill-current" aria-label="Pinned" />}
                      <span className={current ? "truncate" : "line-clamp-2 leading-snug break-words"}>{nameOf(n)}</span>
                    </span>
                    {!current && n.title.trim() && <span className="mt-2 line-clamp-3 text-sm leading-relaxed break-words text-muted-foreground">{n.body.trim()}</span>}
                    <span className="mt-auto block max-w-full truncate pt-2 text-xs text-muted-foreground">{[formatDay(istDate(n.updated_at), { day: "numeric", month: "short" }), n.subject].filter(Boolean).join(", ")}</span>
                  </button>
                </li>
              ))}
              {shown.length === 0 && <li className="col-span-full py-8 text-center text-muted-foreground">No matching notes.</li>}
            </ul>
          </div>
          {current ? (
            <Editor key={current.id} note={current} subjects={subjects} save={save} onBack={() => open(null)} onDelete={() => setDeleting(current)} />
          ) : (
            openId && <p role="status" className="text-sm text-muted-foreground">This note is not here any more.</p>
          )}
        </div>
      )}
      <Modal open={Boolean(deleting)} onClose={() => setDeleting(null)} title="Delete this note?">
        <p className="text-sm text-muted-foreground">{deleting ? nameOf(deleting) : ""} will be gone from all your devices.</p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setDeleting(null)}>Keep it</Button>
          <Button
            variant="destructive"
            onClick={() => {
              if (!deleting) return;
              const id = deleting.id;
              setDeleting(null);
              setDraft(null);
              open(null);
              if (rows.some((r) => r.id === id)) void remove(id);
            }}
          >
            Delete
          </Button>
        </div>
      </Modal>
    </>
  );
}

const SAVE_AFTER_MS = 700;

function Editor({ note, subjects, save, onBack, onDelete }: { note: NoteRow; subjects: string[]; save: (n: NoteRow) => Promise<boolean>; onBack: () => void; onDelete: () => void }) {
  const [value, setValue] = useState(note);
  const [state, setState] = useState<"" | "saving" | "saved" | "failed">("");
  const pending = useRef<NoteRow | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const bodyRef = useRef<HTMLTextAreaElement>(null);

  const flush = useCallback(async () => {
    clearTimeout(timer.current);
    const next = pending.current;
    if (!next) return;
    pending.current = null;
    const ok = await save(next);
    setState(pending.current ? "saving" : ok ? "saved" : "failed");
  }, [save]);

  // Leaving the note, the page or the app must not lose the last words.
  const latest = useRef(flush);
  latest.current = flush;
  useEffect(() => {
    const hidden = () => document.visibilityState === "hidden" && void latest.current();
    document.addEventListener("visibilitychange", hidden);
    return () => {
      document.removeEventListener("visibilitychange", hidden);
      void latest.current();
    };
  }, []);

  useEffect(() => {
    const el = bodyRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [value.body]);

  function change(part: Partial<NoteRow>) {
    const next = { ...value, ...part, updated_at: new Date().toISOString() };
    setValue(next);
    pending.current = next;
    setState("saving");
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), SAVE_AFTER_MS);
  }

  return (
    <article className="min-w-0 rounded-2xl bg-card">
      <div className="flex items-center gap-1 border-b border-border p-1.5">
        <Button variant="ghost" size="icon" onClick={onBack} aria-label="Back to all notes" className="md:hidden"><ArrowLeft className="size-5" /></Button>
        <input
          list="note-subjects"
          aria-label="Subject"
          placeholder="Subject"
          maxLength={120}
          value={value.subject ?? ""}
          onChange={(e) => change({ subject: e.target.value || null })}
          className="h-11 min-w-0 flex-1 bg-transparent px-3 text-sm text-foreground outline-none placeholder:text-muted-foreground"
        />
        <datalist id="note-subjects">{subjects.map((s) => <option key={s} value={s} />)}</datalist>
        <span role="status" className={cn("px-1 text-xs", state === "failed" ? "font-semibold text-destructive" : "text-muted-foreground")}>{{ "": "", saving: "Saving", saved: "Saved", failed: "Not saved" }[state]}</span>
        <Button variant="ghost" size="icon" aria-pressed={value.pinned} aria-label={value.pinned ? "Unpin note" : "Pin note"} onClick={() => change({ pinned: !value.pinned })}>
          <Pin className={cn("size-5", value.pinned && "fill-current text-primary")} />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Delete note"
          onClick={() => {
            clearTimeout(timer.current);
            pending.current = null;
            onDelete();
          }}
        >
          <Trash2 className="size-5" />
        </Button>
      </div>
      <div className="p-5 sm:p-8">
        <input
          autoFocus={!note.title && !note.body}
          aria-label="Title"
          placeholder="Title"
          maxLength={200}
          value={value.title}
          onChange={(e) => change({ title: e.target.value })}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              bodyRef.current?.focus();
            }
          }}
          className="w-full bg-transparent font-display text-2xl font-bold tracking-tight sm:text-3xl text-foreground outline-none placeholder:text-muted-foreground"
        />
        <textarea
          ref={bodyRef}
          aria-label="Note"
          placeholder="Write here"
          maxLength={100000}
          value={value.body}
          onChange={(e) => change({ body: e.target.value })}
          className="mt-3 min-h-[50dvh] w-full resize-none bg-transparent text-base leading-[1.8] text-foreground outline-none placeholder:text-muted-foreground"
        />
      </div>
    </article>
  );
}
