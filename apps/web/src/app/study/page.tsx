"use client";

import React, { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, Bookmark, FileText, Folder, Image as ImageIcon, Link2, Search } from "lucide-react";
import { currentTermCourses, getTodayIsoIST } from "@cadence/shared";
import { AppShell } from "@/components/app-shell";
import { DocViewer, type ViewerFile } from "@/components/doc-viewer";
import { Button, Card, EmptyState, Input, PageHeader, Skeleton } from "@/components/ui";
import { useApp } from "@/components/providers";
import { createClient } from "@/lib/supabase/client";
import { newRow, usePersonalRows, type BookmarkRow } from "@/lib/personal-rows";
import type { LibraryHit, LibraryItem, LibraryShelf, LibrarySubjectDetail, LibrarySubjectSummary } from "@/lib/study-library-types";
import { cn } from "@/lib/utils";

interface ArchiveCourse {
  id: string;
  course_code: string;
  course_name: string;
}

interface LibraryInfo {
  files: number;
  subjects: number;
  sources: Array<{ label: string; url: string | null }>;
}

export default function StudyPage() {
  return (
    <AppShell allowGuest>
      <Suspense fallback={<Skeleton className="h-64" />}>
        <Study />
      </Suspense>
    </AppShell>
  );
}

function Study() {
  const params = useSearchParams();
  const slug = params.get("subject");
  const code = params.get("code");
  if (slug) return <SubjectView key={slug} slug={slug} openKey={params.get("open")} tab={params.get("tab")} />;
  if (code) return <ArchiveView key={code} code={code} />;
  return <Browse initialQuery={params.get("q") ?? ""} />;
}

function useBookmarks() {
  const { user, toast } = useApp();
  const router = useRouter();
  const { rows, save, remove } = usePersonalRows<BookmarkRow>("study_bookmarks");
  const byKey = useMemo(() => new Map(rows.map((r) => [r.resource_key, r])), [rows]);
  function toggle(item: LibraryItem, slug: string, subject: string) {
    if (!user) {
      toast("Sign in to save files", "info");
      router.push("/auth");
      return;
    }
    const existing = byKey.get(item.key);
    if (existing) void remove(existing.id);
    else void save({ ...newRow(), resource_key: item.key, slug, subject, name: item.name.slice(0, 400) });
  }
  return { rows, has: (key: string) => byKey.has(key), toggle };
}

function Browse({ initialQuery }: { initialQuery: string }) {
  const { user } = useApp();
  const supabase = useMemo(() => createClient(), []);
  const [query, setQuery] = useState(initialQuery);
  const [semester, setSemester] = useState<number | null>(null);
  const [subjects, setSubjects] = useState<LibrarySubjectSummary[] | null>(null);
  const [items, setItems] = useState<LibraryHit[]>([]);
  const [archive, setArchive] = useState<ArchiveCourse[]>([]);
  const [info, setInfo] = useState<LibraryInfo | null>(null);
  const [failed, setFailed] = useState(false);
  const [mine, setMine] = useState<Array<{ code: string; title: string; subject: LibrarySubjectSummary | null }>>([]);
  const [open, setOpen] = useState<LibraryHit | null>(null);
  const saved = useBookmarks();
  const q = query.trim();

  useEffect(() => {
    const abort = new AbortController();
    const timer = setTimeout(
      async () => {
        const qs = new URLSearchParams();
        if (q) qs.set("q", q);
        if (semester) qs.set("semester", String(semester));
        try {
          const [lib, codes] = await Promise.all([
            fetch(`/api/v1/library?${qs}`, { signal: abort.signal }).then((r) => (r.ok ? r.json() : Promise.reject(new Error()))),
            q.length > 1 && !semester
              ? fetch(`/api/v1/academics/pyq?mode=courses&limit=12&q=${encodeURIComponent(q)}`, { signal: abort.signal })
                  .then((r) => (r.ok ? r.json() : null))
                  .catch(() => null)
              : null,
          ]);
          setSubjects(lib.subjects ?? []);
          setItems(lib.items ?? []);
          setInfo(lib.info);
          setArchive(codes?.courses ?? []);
          setFailed(false);
        } catch {
          if (!abort.signal.aborted) setFailed(true);
        }
      },
      q ? 200 : 0
    );
    return () => {
      clearTimeout(timer);
      abort.abort();
    };
  }, [q, semester]);

  useEffect(() => {
    if (!user) return;
    let live = true;
    void (async () => {
      const { data } = await supabase.from("student_enrollments").select("course_code,course_title,term").eq("user_id", user.id).eq("is_active", true);
      const courses = [...new Map(currentTermCourses(data ?? [], getTodayIsoIST()).map((c) => [c.course_code, c])).values()];
      if (!courses.length) return;
      const qs = new URLSearchParams(courses.map((c) => ["course", `${c.course_code}|${c.course_title ?? ""}`]));
      const res = await fetch(`/api/v1/library?${qs}`);
      if (!res.ok || !live) return;
      const { matches } = await res.json();
      setMine(courses.map((c, i) => ({ code: c.course_code, title: c.course_title ?? c.course_code, subject: matches[i]?.subject ?? null })));
    })();
    return () => {
      live = false;
    };
  }, [supabase, user]);

  return (
    <>
      <PageHeader title="Study library" subtitle={info ? `${info.files.toLocaleString("en-IN")} papers, question banks and notes for ${info.subjects} subjects.` : "Papers, question banks and notes."} />
      <div className="relative">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
        <Input type="search" aria-label="Search the library" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Subject, unit, or course code, like DBMS unit 2" className="h-12 pl-10" />
      </div>
      <div className="-mx-4 mt-3 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0">
        {[null, 1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
          <Chip key={n ?? "all"} active={semester === n} onClick={() => setSemester(n)}>
            {n ? `Sem ${n}` : "All"}
          </Chip>
        ))}
      </div>

      {failed && <p role="alert" className="mt-6 text-sm text-[var(--danger)]">The library did not load. Check your connection and try again.</p>}

      {!q && !semester && mine.length > 0 && (
        <Section title="Your courses">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {mine.map((c) => (
              <SubjectCard key={c.code} href={c.subject ? `/study?subject=${c.subject.slug}` : `/study?code=${encodeURIComponent(c.code)}`} name={c.title} short={null} detail={c.subject ? counts(c.subject) : "Past papers by course code"} tag={c.code} />
            ))}
          </div>
        </Section>
      )}

      {!q && !semester && saved.rows.length > 0 && (
        <Section title="Saved">
          <Card className="divide-y divide-[var(--border)] p-0">
            {saved.rows.slice(0, 12).map((b) => (
              <Link key={b.id} href={`/study?subject=${b.slug}&open=${b.resource_key}`} className="flex min-h-14 items-center gap-3 px-4 py-2.5 hover:bg-[var(--surface-muted)]">
                <Bookmark className="h-4 w-4 shrink-0 fill-current text-[var(--primary)]" />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold">{b.name}</span>
                  <span className="block truncate text-xs text-[var(--text-muted)]">{b.subject}</span>
                </span>
              </Link>
            ))}
          </Card>
        </Section>
      )}

      {subjects === null && !failed && (
        <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 9 }, (_, i) => (
            <Skeleton key={i} className="h-20" />
          ))}
        </div>
      )}

      {subjects && subjects.length > 0 && (
        <>
          {(q ? [{ title: "Subjects", list: subjects }] : bySemester(subjects, semester)).map((group) => (
            <Section key={group.title} title={group.title}>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {group.list.map((s) => (
                  <SubjectCard key={s.slug} href={`/study?subject=${s.slug}`} name={s.name} short={s.short} detail={counts(s)} />
                ))}
              </div>
            </Section>
          ))}
        </>
      )}

      {items.length > 0 && (
        <Section title="Files">
          <Card className="divide-y divide-[var(--border)] p-0">
            {items.map((i) => (
              <FileRow key={`${i.slug}-${i.key}`} item={i} detail={[i.subject, place(i), i.type].filter(Boolean).join(" · ")} saved={saved.has(i.key)} onOpen={() => setOpen(i)} onSave={() => saved.toggle(i, i.slug, i.subject)} />
            ))}
          </Card>
        </Section>
      )}

      {archive.length > 0 && (
        <Section title="Past papers by course code">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {archive.map((c) => (
              <SubjectCard key={c.id} href={`/study?code=${encodeURIComponent(c.course_code)}`} name={c.course_name} tag={c.course_code} />
            ))}
          </div>
        </Section>
      )}

      {subjects?.length === 0 && items.length === 0 && archive.length === 0 && (
        <div className="mt-6">
          <EmptyState
            icon={<Search className="h-5 w-5" />}
            title="Nothing matches that"
            description="Try the subject's full name, its short name, or the course code."
            action={
              q ? (
                <Link href={`/assistant?q=${encodeURIComponent(`Find notes for ${q}`)}`}>
                  <Button variant="outline">Ask Cadence to look</Button>
                </Link>
              ) : undefined
            }
          />
        </div>
      )}

      {info && !q && (
        <p className="mt-8 text-xs leading-relaxed text-[var(--text-muted)]">
          Files stay with the students who shared them:{" "}
          {info.sources.map((s, i) => (
            <React.Fragment key={s.label}>
              {i > 0 && ", "}
              {s.url ? (
                <a href={s.url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">
                  {s.label}
                </a>
              ) : (
                s.label
              )}
            </React.Fragment>
          ))}
          . Indexed by{" "}
          <a href="https://github.com/Marzykun/srm-notes" target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">
            SRM Notes Hub
          </a>
          .
        </p>
      )}

      <DocViewer
        file={open && toViewer(open, open.subject)}
        onClose={() => setOpen(null)}
        saved={open ? saved.has(open.key) : false}
        onToggleSave={open ? () => saved.toggle(open, open.slug, open.subject) : undefined}
      />
    </>
  );
}

type TabId = "papers" | "questions" | "notes" | "lab" | "more";
const TABS: Array<{ id: TabId; label: string; shelves: LibraryShelf[] }> = [
  { id: "papers", label: "Papers", shelves: ["endsem", "ct", "papers"] },
  { id: "questions", label: "Questions", shelves: ["questions"] },
  { id: "notes", label: "Notes", shelves: ["notes"] },
  { id: "lab", label: "Lab", shelves: ["lab"] },
  { id: "more", label: "More", shelves: ["assignments", "syllabus", "books", "projects", "videos"] },
];
const GROUP_TITLE: Partial<Record<LibraryShelf, string>> = {
  endsem: "End semester papers",
  papers: "Other papers",
  lab: "Lab manuals and records",
  assignments: "Assignments",
  syllabus: "Syllabus and lesson plan",
  books: "Books",
  projects: "Projects",
  videos: "Videos and links",
};

/** The heading a file sits under. Files arrive in reading order, so groups do too. */
function groupTitle(i: LibraryItem): string {
  if (i.shelf === "ct") return `CT${i.test} papers`;
  const fixed = GROUP_TITLE[i.shelf];
  if (fixed) return fixed;
  if (i.unit) return `Unit ${i.unit}`;
  return i.test ? `For CT${i.test}` : "Whole subject";
}

const GROUP_LIMIT = 10;

function SubjectView({ slug, openKey, tab }: { slug: string; openKey: string | null; tab: string | null }) {
  const router = useRouter();
  const [subject, setSubject] = useState<LibrarySubjectDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [unit, setUnit] = useState<number | null>(null);
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const saved = useBookmarks();

  useEffect(() => {
    let live = true;
    fetch(`/api/v1/library?subject=${encodeURIComponent(slug)}`)
      .then(async (r) => {
        const json = await r.json();
        if (!live) return;
        if (r.ok) setSubject(json.subject);
        else setError(json.error);
      })
      .catch(() => live && setError("This subject did not load. Check your connection and try again."));
    return () => {
      live = false;
    };
  }, [slug]);

  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const searching = words.length > 0;
  const tabs = useMemo(
    () => TABS.map((t) => ({ ...t, items: (subject?.items ?? []).filter((i) => t.shelves.includes(i.shelf)) })).filter((t) => t.items.length),
    [subject]
  );
  const open = subject?.items.find((i) => i.key === openKey) ?? null;
  const active = tabs.find((t) => t.id === tab) ?? tabs[0];
  const units = searching ? [] : [...new Set((active?.items ?? []).filter((i) => i.shelf !== "ct").map((i) => i.unit).filter((n): n is number => n !== null))].sort();
  const chosenUnit = unit && units.includes(unit) ? unit : null;

  const groups = new Map<string, LibraryItem[]>();
  const pool = searching
    ? (subject?.items ?? []).filter((i) => {
        const text = `${i.name} ${i.note ?? ""} ${groupTitle(i)} ${place(i) ?? ""} ${i.type}`.toLowerCase();
        return words.every((w) => text.includes(w));
      })
    : (active?.items ?? []).filter((i) => !chosenUnit || i.unit === chosenUnit);
  for (const i of pool) {
    const label = searching && (i.shelf === "notes" || i.shelf === "questions") ? `${i.shelf === "notes" ? "Notes" : "Questions"}, ${groupTitle(i)}` : groupTitle(i);
    groups.set(label, [...(groups.get(label) ?? []), i]);
  }

  const go = (next: { tab?: string; open?: string | null }) => {
    const qs = new URLSearchParams({ subject: slug });
    const nextTab = next.tab ?? tab;
    if (nextTab) qs.set("tab", nextTab);
    if (next.open) qs.set("open", next.open);
    router[next.open ? "push" : "replace"](`/study?${qs}`, { scroll: false });
  };

  if (error) return <Missing message={error} />;
  if (!subject) return <Skeleton className="h-64" />;

  return (
    <>
      <BackLink />
      <PageHeader
        title={subject.name}
        subtitle={[subject.short, subject.semesters.length ? `Semester ${subject.semesters.join(" and ")}` : null, subject.codes.join(", ") || null].filter(Boolean).join(" · ")}
      />
      {(subject.tip || subject.strategies.length > 0) && (
        <Card className="mb-5">
          {subject.tip && <p className="text-sm">{subject.tip}</p>}
          {subject.strategies.length > 0 && (
            <details className={subject.tip ? "mt-3" : ""}>
              <summary className="cursor-pointer text-sm font-semibold">How to prepare</summary>
              <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm text-[var(--text-muted)]">
                {subject.strategies.map((s) => (
                  <li key={s.name}>
                    {s.url ? (
                      <a href={s.url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">
                        {s.name}
                      </a>
                    ) : (
                      s.name
                    )}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </Card>
      )}
      <Input type="search" aria-label={`Search in ${subject.name}`} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search this subject" className="h-12" />
      {!searching && (
        <div role="tablist" aria-label="Kinds of files" className="-mx-4 mt-3 flex overflow-x-auto border-b border-[var(--border)] px-4 [scrollbar-width:none] sm:mx-0 sm:px-0">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={t.id === active?.id}
              onClick={() => go({ tab: t.id })}
              className={cn(
                "-mb-px h-12 shrink-0 cursor-pointer whitespace-nowrap border-b-2 px-4 text-sm font-semibold",
                t.id === active?.id ? "border-[var(--primary)] text-[var(--primary-ink)]" : "border-transparent text-[var(--text-muted)] hover:text-[var(--text)]"
              )}
            >
              {t.label} <span className="font-normal">{t.items.length}</span>
            </button>
          ))}
        </div>
      )}
      {units.length > 1 && (
        <div className="-mx-4 mt-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:px-0">
          <Chip active={!chosenUnit} onClick={() => setUnit(null)}>All units</Chip>
          {units.map((n) => (
            <Chip key={n} active={chosenUnit === n} onClick={() => setUnit(n)}>Unit {n}</Chip>
          ))}
        </div>
      )}
      {groups.size === 0 && <p className="mt-8 text-center text-sm text-[var(--text-muted)]">Nothing here matches. Try fewer words.</p>}
      {[...groups].map(([title, list]) => {
        const id = `${active?.id}-${title}`;
        const all = expanded.has(id) || searching || Boolean(chosenUnit) || list.length <= GROUP_LIMIT + 2;
        return (
          <Section key={title} title={title} count={list.length}>
            <Card className="divide-y divide-[var(--border)] p-0">
              {(all ? list : list.slice(0, GROUP_LIMIT)).map((item) => (
                <FileRow
                  key={item.key}
                  item={item}
                  detail={[item.type, item.note, item.source].filter(Boolean).join(" · ")}
                  saved={saved.has(item.key)}
                  onOpen={() => go({ open: item.key })}
                  onSave={() => saved.toggle(item, slug, subject.name)}
                />
              ))}
              {!all && (
                <button type="button" onClick={() => setExpanded((p) => new Set(p).add(id))} className="min-h-12 w-full cursor-pointer text-sm font-semibold text-[var(--primary-ink)] hover:bg-[var(--surface-muted)]">
                  Show {list.length - GROUP_LIMIT} more
                </button>
              )}
            </Card>
          </Section>
        );
      })}
      <DocViewer file={open && toViewer(open, subject.name)} onClose={() => go({ open: null })} saved={open ? saved.has(open.key) : false} onToggleSave={open ? () => saved.toggle(open, slug, subject.name) : undefined} />
    </>
  );
}

interface ArchivePaper {
  id: string;
  title?: string;
  exam_type?: string;
  year?: string | number;
  files?: Array<{ id: string; filename?: string; proxy_url: string; public_url?: string }>;
}

function ArchiveView({ code }: { code: string }) {
  const [data, setData] = useState<{ course_code: string; course: { course_name: string } | null; papers: ArchivePaper[]; error: string | null } | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState<ViewerFile | null>(null);
  useEffect(() => {
    let live = true;
    fetch(`/api/v1/academics/pyq?mode=papers&course_code=${encodeURIComponent(code)}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error())))
      .then((d) => live && (d.error ? setFailed(true) : setData(d)))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [code]);

  if (failed) return <Missing message="The past-paper archive is not answering. It sleeps when unused, so try again in a minute." />;
  if (!data)
    return (
      <>
        <BackLink />
        <p className="mb-3 text-sm text-[var(--text-muted)]">Getting papers for {code}. The archive can take up to a minute to wake.</p>
        <Skeleton className="h-64" />
      </>
    );
  const withFiles = data.papers.filter((p) => p.files?.length);
  return (
    <>
      <BackLink />
      <PageHeader title={data.course?.course_name ?? data.course_code} subtitle={data.course_code} />
      {withFiles.length === 0 ? (
        <EmptyState icon={<FileText className="h-5 w-5" />} title="No papers for this course yet" description="The archive lists this course but has no files for it." />
      ) : (
        <Card className="divide-y divide-[var(--border)] p-0">
          {withFiles.flatMap((p) =>
            (p.files ?? []).map((f) => {
              const name = [p.title ?? data.course_code, p.exam_type, p.year].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).join(" · ");
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setOpen({ name, detail: data.course?.course_name, kind: "pdf", embed: f.proxy_url, url: f.public_url ?? f.proxy_url })}
                  className="flex min-h-14 w-full cursor-pointer items-center gap-3 px-4 py-2.5 text-left text-sm font-semibold hover:bg-[var(--surface-muted)]"
                >
                  <FileText className="h-4 w-4 shrink-0 text-[var(--primary)]" />
                  <span className="min-w-0 break-words">{name}</span>
                </button>
              );
            })
          )}
        </Card>
      )}
      <DocViewer file={open} onClose={() => setOpen(null)} />
    </>
  );
}

const plural = (n: number, word: string) => (n ? `${n} ${word}${n === 1 ? "" : "s"}` : null);
const counts = (s: LibrarySubjectSummary) =>
  [plural(s.papers, "paper"), plural(s.questions, "question set"), s.notes ? `${s.notes} notes` : null].filter(Boolean).join(", ") || plural(s.total, "file") || "";
const place = (i: LibraryItem) => (i.unit && !i.name.includes(`Unit ${i.unit}`) ? `Unit ${i.unit}` : i.test && !i.name.includes(`CT${i.test}`) ? `CT${i.test}` : null);

function bySemester(subjects: LibrarySubjectSummary[], only: number | null) {
  if (only) return [{ title: `Semester ${only}`, list: subjects }];
  const groups = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ title: `Semester ${n}`, list: subjects.filter((s) => s.semesters[0] === n) }));
  return [...groups, { title: "Electives and others", list: subjects.filter((s) => !s.semesters.length) }].filter((g) => g.list.length);
}
const toViewer = (i: LibraryItem, subject: string): ViewerFile => ({ name: i.name, detail: `${subject} · ${i.source}`, kind: i.kind, embed: i.embed, pages: i.pages, url: i.url });

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "h-11 shrink-0 cursor-pointer whitespace-nowrap rounded-full border px-4 text-sm font-semibold transition-colors",
        active ? "border-transparent bg-[var(--primary-soft)] text-[var(--primary-ink)]" : "border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)] hover:text-[var(--text)]"
      )}
    >
      {children}
    </button>
  );
}

function Section({ title, count, children }: { title: string; count?: number; children: React.ReactNode }) {
  return (
    <section className="mt-6">
      <h2 className="mb-2.5 break-words text-sm font-bold text-[var(--text)]">
        {title}
        {count !== undefined && <span className="ml-2 font-normal text-[var(--text-muted)]">{count}</span>}
      </h2>
      {children}
    </section>
  );
}

function SubjectCard({ href, name, short, detail, tag }: { href: string; name: string; short?: string | null; detail?: string; tag?: string }) {
  return (
    <Link href={href} className="flex min-h-20 flex-col justify-center rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3 transition-colors hover:border-[var(--primary)]">
      <span className="line-clamp-2 text-sm font-bold text-[var(--text)]">{name}</span>
      <span className="mt-1 text-xs text-[var(--text-muted)]">{[short, tag, detail].filter(Boolean).join(" · ")}</span>
    </Link>
  );
}

function FileRow({ item, detail, saved, onOpen, onSave }: { item: LibraryItem; detail: string; saved: boolean; onOpen: () => void; onSave: () => void }) {
  const Icon = item.kind === "folder" ? Folder : item.kind === "image" || item.kind === "album" ? ImageIcon : item.kind === "link" ? Link2 : FileText;
  return (
    <div className="flex items-center hover:bg-[var(--surface-muted)]">
      <button type="button" onClick={onOpen} className="flex min-h-14 min-w-0 flex-1 cursor-pointer items-center gap-3 py-2.5 pl-4 text-left">
        <Icon className="h-4 w-4 shrink-0 text-[var(--primary)]" />
        <span className="min-w-0">
          <span className="line-clamp-2 break-words text-sm font-semibold text-[var(--text)]">{item.name}</span>
          <span className="block truncate text-xs text-[var(--text-muted)]">{detail}</span>
        </span>
      </button>
      <button type="button" onClick={onSave} aria-pressed={saved} aria-label={saved ? `Remove ${item.name} from saved` : `Save ${item.name}`} className="flex h-12 w-12 shrink-0 cursor-pointer items-center justify-center text-[var(--text-muted)] hover:text-[var(--primary)]">
        <Bookmark className={cn("h-4 w-4", saved && "fill-current text-[var(--primary)]")} />
      </button>
    </div>
  );
}

function BackLink() {
  return (
    <Link href="/study" className="-ml-2 mb-2 inline-flex h-11 items-center gap-1.5 rounded-lg px-2 text-sm font-semibold text-[var(--text-muted)] hover:text-[var(--text)]">
      <ArrowLeft className="h-4 w-4" /> Library
    </Link>
  );
}

function Missing({ message }: { message: string }) {
  return (
    <>
      <BackLink />
      <EmptyState icon={<FileText className="h-5 w-5" />} title="Not available" description={message} />
    </>
  );
}
