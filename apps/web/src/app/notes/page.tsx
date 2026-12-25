"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, NotebookPen, Pin, Plus, Trash2 } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { Button, EmptyState, Input, Modal, PageHeader, Skeleton } from "@/components/ui";
import { newRow, usePersonalRows, type NoteRow } from "@/lib/personal-rows";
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
        <PageHeader title="My notes" actions={<Button onClick={create}><Plus className="h-4 w-4" /> New note</Button>} />
      </div>
      {onDevice && <p className="mb-3 text-xs text-[var(--text-muted)]">Saved on this device for now. Notes move to your account when the server is reachable.</p>}
      {loading ? (
        <Skeleton className="h-64" />
      ) : rows.length === 0 && !current ? (
        <EmptyState icon={<NotebookPen className="h-5 w-5" />} title="No notes yet" description="Write what the teacher said would come, formulas, or a doubt to ask." action={<Button onClick={create}>Write a note</Button>} />
      ) : (
        <div className="grid gap-5 md:grid-cols-[minmax(0,17rem)_minmax(0,1fr)] lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
          <div className={cn(current && "hidden md:block")}>
            <Input type="search" aria-label="Search notes" placeholder="Search notes" value={query} onChange={(e) => setQuery(e.target.value)} />
            {subjects.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-2">
                {[null, ...subjects].map((s) => (
                  <button
                    key={s ?? "all"}
                    type="button"
                    aria-pressed={subject === s}
                    onClick={() => setSubject(s)}
                    className={cn("h-10 max-w-full cursor-pointer truncate rounded-full border px-4 text-sm font-semibold", subject === s ? "border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary-ink)]" : "border-[var(--border)] text-[var(--text-muted)]")}
                  >
                    {s ?? "All"}
                  </button>
                ))}
              </div>
            )}
            <ul className="mt-3 divide-y divide-[var(--border)] overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)]">
              {shown.map((n) => (
                <li key={n.id}>
                  <button type="button" onClick={() => open(n.id)} aria-current={n.id === openId ? "true" : undefined} className={cn("block w-full cursor-pointer px-4 py-3 text-left hover:bg-[var(--surface-muted)]", n.id === openId && "bg-[var(--primary-soft)]")}>
                    <span className="flex items-center gap-1.5 text-sm font-semibold">
                      {n.pinned && <Pin className="h-3.5 w-3.5 shrink-0 fill-current" aria-label="Pinned" />}
                      <span className="truncate">{nameOf(n)}</span>
                    </span>
                    <span className="mt-0.5 block truncate text-xs text-[var(--text-muted)]">{[formatDay(istDate(n.updated_at), { day: "numeric", month: "short" }), n.subject].filter(Boolean).join(" · ")}</span>
                  </button>
                </li>
              ))}
              {shown.length === 0 && <li className="px-4 py-6 text-center text-sm text-[var(--text-muted)]">No matching notes.</li>}
            </ul>
          </div>
          {current ? (
            <Editor key={current.id} note={current} subjects={subjects} save={save} onBack={() => open(null)} onDelete={() => setDeleting(current)} />
          ) : (
            <p className="hidden items-center justify-center rounded-2xl border border-dashed border-[var(--border)] text-sm text-[var(--text-muted)] md:flex md:min-h-64">{openId ? "This note is not here any more." : "Pick a note to read it."}</p>
          )}
        </div>
      )}
      <Modal open={Boolean(deleting)} onClose={() => setDeleting(null)} title="Delete this note?">
        <p className="text-sm text-[var(--text-muted)]">{deleting ? nameOf(deleting) : ""} will be gone from all your devices.</p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setDeleting(null)}>Keep it</Button>
          <Button
            variant="danger"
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
    <article className="min-w-0 rounded-2xl border border-[var(--border)] bg-[var(--surface)]">
      <div className="flex items-center gap-1 border-b border-[var(--border)] p-1.5">
        <Button variant="ghost" size="icon" onClick={onBack} aria-label="Back to all notes" className="md:hidden"><ArrowLeft className="h-5 w-5" /></Button>
        <input
          list="note-subjects"
          aria-label="Subject"
          placeholder="Subject"
          maxLength={120}
          value={value.subject ?? ""}
          onChange={(e) => change({ subject: e.target.value || null })}
          className="h-11 min-w-0 flex-1 bg-transparent px-3 text-sm text-[var(--text)] outline-none placeholder:text-[var(--text-muted)]"
        />
        <datalist id="note-subjects">{subjects.map((s) => <option key={s} value={s} />)}</datalist>
        <span role="status" className={cn("px-1 text-xs", state === "failed" ? "font-semibold text-[var(--danger)]" : "text-[var(--text-muted)]")}>{{ "": "", saving: "Saving", saved: "Saved", failed: "Not saved" }[state]}</span>
        <Button variant="ghost" size="icon" aria-pressed={value.pinned} aria-label={value.pinned ? "Unpin note" : "Pin note"} onClick={() => change({ pinned: !value.pinned })}>
          <Pin className={cn("h-5 w-5", value.pinned && "fill-current text-[var(--primary)]")} />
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
          <Trash2 className="h-5 w-5" />
        </Button>
      </div>
      <div className="p-4 sm:p-6">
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
          className="w-full bg-transparent text-xl font-extrabold tracking-tight text-[var(--text)] outline-none placeholder:text-[var(--text-muted)]"
        />
        <textarea
          ref={bodyRef}
          aria-label="Note"
          placeholder="Write here"
          maxLength={100000}
          value={value.body}
          onChange={(e) => change({ body: e.target.value })}
          className="mt-3 min-h-[50dvh] w-full resize-none bg-transparent text-base leading-relaxed text-[var(--text)] outline-none placeholder:text-[var(--text-muted)]"
        />
      </div>
    </article>
  );
}
