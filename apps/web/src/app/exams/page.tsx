"use client";

import React, { Suspense, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ClipboardList, Copy, Pencil, Plus, Share2, Trash2, Users } from "lucide-react";
import { currentTermCourses, getTodayIsoIST } from "@cadence/shared";
import { AppShell } from "@/components/app-shell";
import { useApp } from "@/components/providers";
import { Sticker } from "@/components/poster";
import { Badge, Button, Card, EmptyState, Input, Modal, PageHeader, Select, Skeleton, Textarea } from "@/components/ui";
import { createClient } from "@/lib/supabase/client";
import { examTime, useClassExams, type ClassExam, type ClassRole, type MyClass } from "@/lib/class-exams";
import { hue } from "@/lib/hue";
import { cn, daysBetween, formatDay } from "@/lib/utils";

const EXAM_NAMES = ["CT1", "CT2", "CT3", "Lab internal", "Model exam", "Quiz", "Review"];
const ROLE_LABEL: Record<ClassRole, string> = { owner: "Owner", rep: "Rep", member: "Student" };

export default function ExamsPage() {
  return (
    <AppShell>
      <Suspense fallback={<Skeleton className="h-64" />}>
        <Exams />
      </Suspense>
    </AppShell>
  );
}

function Exams() {
  const router = useRouter();
  const inviteCode = useSearchParams().get("join") ?? "";
  const { toast } = useApp();
  const supabase = useMemo(() => createClient(), []);
  const { classes, exams, status, reload } = useClassExams();
  const today = getTodayIsoIST();
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<ClassExam | null>(null);
  const [deleting, setDeleting] = useState<ClassExam | null>(null);
  const [managing, setManaging] = useState<MyClass | null>(null);
  const [joining, setJoining] = useState(false);
  const [showPast, setShowPast] = useState(false);

  useEffect(() => {
    if (inviteCode) setJoining(true);
  }, [inviteCode]);

  const canEdit = new Set(classes.filter((c) => c.role !== "member").map((c) => c.id));
  const className = new Map(classes.map((c) => [c.id, c.name]));
  const upcoming = exams.filter((e) => e.exam_date >= today);
  const past = exams.filter((e) => e.exam_date < today).reverse();

  async function removeExam() {
    if (!deleting) return;
    const { error } = await supabase.from("class_exams").delete().eq("id", deleting.id);
    if (error) toast("Not removed", "error", error.message);
    else toast("Removed for the whole class", "success");
    setDeleting(null);
    void reload();
  }

  function finishJoin() {
    setJoining(false);
    if (inviteCode) router.replace("/exams");
    void reload();
  }

  return (
    <>
      <PageHeader
        title="Exams"
        subtitle="Your class rep adds each internal exam once. It shows in everyone's calendar."
        actions={
          <>
            {classes.length > 0 && (
              <Button variant="outline" onClick={() => setJoining(true)}>
                Join or create
              </Button>
            )}
            {canEdit.size > 0 && (
              <Button onClick={() => setAdding(true)}>
                <Plus className="size-4" /> Add exams
              </Button>
            )}
          </>
        }
      />

      {status === "loading" && <Skeleton className="h-64" />}
      {status === "failed" && (
        <EmptyState icon={<ClipboardList className="size-5" />} title="Exams did not load" description="Check your connection and try again." action={<Button onClick={() => void reload()}>Try again</Button>} />
      )}
      {status === "not-set-up" && (
        <EmptyState icon={<ClipboardList className="size-5" />} title="Class exams are not switched on yet" description="The database still needs its class exams update. Ask whoever runs Cadence to apply it." />
      )}

      {status === "ready" && classes.length === 0 && (
        <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-2">
          <Card>
            <ClassStart initialCode={inviteCode} onDone={finishJoin} />
          </Card>
          <Sticker word="Class exams" color="violet" className="mx-auto hidden size-72 lg:inline-flex">
            <ClipboardList className="size-24" strokeWidth={1.5} />
          </Sticker>
        </div>
      )}

      {status === "ready" && classes.length > 0 && (
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-[minmax(0,1fr)_19rem]">
          <div>
            {upcoming.length === 0 ? (
              <EmptyState
                icon={<ClipboardList className="size-5" />}
                title="No exams coming up"
                description={canEdit.size ? "Add the dates once and your whole class gets them." : "They appear here as soon as your class rep adds them."}
                action={canEdit.size ? <Button onClick={() => setAdding(true)}>Add exams</Button> : undefined}
              />
            ) : (
              <ExamList exams={upcoming} today={today} className={classes.length > 1 ? className : undefined} canEdit={canEdit} onEdit={setEditing} onDelete={setDeleting} />
            )}
            {past.length > 0 && (
              <div className="mt-6">
                <Button variant="ghost" size="sm" onClick={() => setShowPast((v) => !v)} aria-expanded={showPast}>
                  {showPast ? "Hide" : "Show"} {past.length} past {past.length === 1 ? "exam" : "exams"}
                </Button>
                {showPast && <ExamList exams={past} today={today} className={classes.length > 1 ? className : undefined} canEdit={canEdit} onEdit={setEditing} onDelete={setDeleting} />}
              </div>
            )}
          </div>
          <div className="flex flex-col gap-3">
            {classes.map((c) => (
              <ClassCard key={c.id} item={c} onManage={() => setManaging(c)} />
            ))}
          </div>
        </div>
      )}

      <Modal open={joining && classes.length > 0} onClose={finishJoin} title="Join or create a class">
        <ClassStart initialCode={inviteCode} onDone={finishJoin} />
      </Modal>
      <Modal open={adding} onClose={() => setAdding(false)} title="Add exams for your class" description="Fill in only the subjects that have a date." size="wide">
        <AddExams
          classes={classes.filter((c) => canEdit.has(c.id))}
          onDone={() => {
            setAdding(false);
            void reload();
          }}
        />
      </Modal>
      <Modal open={Boolean(editing)} onClose={() => setEditing(null)} title="Edit exam" description="The change shows for the whole class.">
        {editing && (
          <EditExam
            exam={editing}
            onDone={() => {
              setEditing(null);
              void reload();
            }}
          />
        )}
      </Modal>
      <Modal open={Boolean(deleting)} onClose={() => setDeleting(null)} title="Remove this exam?" description={deleting ? `${deleting.exam_name} ${deleting.subject} leaves everyone's calendar.` : undefined}>
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => setDeleting(null)}>
            Keep it
          </Button>
          <Button variant="destructive" onClick={() => void removeExam()}>
            Remove exam
          </Button>
        </div>
      </Modal>
      <Modal open={Boolean(managing)} onClose={() => setManaging(null)} title={managing?.name ?? ""}>
        {managing && (
          <ManageClass
            item={managing}
            onLeft={() => {
              setManaging(null);
              void reload();
            }}
            onChanged={() => void reload()}
          />
        )}
      </Modal>
    </>
  );
}

function ExamList({ exams, today, className, canEdit, onEdit, onDelete }: { exams: ClassExam[]; today: string; className?: Map<string, string>; canEdit: Set<string>; onEdit: (e: ClassExam) => void; onDelete: (e: ClassExam) => void }) {
  return (
    <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
      {exams.map((e, i) => {
        const days = daysBetween(today, e.exam_date);
        // The next exam leads the page, filled with its subject's colour.
        const next = i === 0 && days >= 0;
        return (
          <li key={e.id} style={hue(e.subject)} className={cn("flex min-w-0 flex-col rounded-2xl border p-5", next ? "lit md:col-span-2 md:p-7" : days < 0 ? "border-border" : "tint")}>
            <div className="flex items-start justify-between gap-3">
              <p className={next ? "" : "text-hue"}>
                <span className={cn("num", next ? "text-7xl sm:text-8xl" : "text-5xl")}>{Math.abs(days)}</span>
                <span className="ml-2 text-sm">{`${Math.abs(days) === 1 ? "day" : "days"}${days < 0 ? " ago" : ""}`}</span>
              </p>
              {canEdit.has(e.class_id) && (
                <div className="-mt-2 -mr-2 flex shrink-0">
                  <Button variant="ghost" size="icon" className={cn(next && "hover:bg-ink/10")} aria-label={`Edit ${e.exam_name} ${e.subject}`} onClick={() => onEdit(e)}>
                    <Pencil />
                  </Button>
                  <Button variant="ghost" size="icon" className={cn(next && "hover:bg-ink/10")} aria-label={`Remove ${e.exam_name} ${e.subject}`} onClick={() => onDelete(e)}>
                    <Trash2 />
                  </Button>
                </div>
              )}
            </div>
            <h2 className={cn("mt-4 break-words", next ? "text-2xl sm:text-3xl" : "text-lg")}>{e.subject}</h2>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              {[e.exam_name, formatDay(e.exam_date), examTime(e) || "time not set", e.venue, className?.get(e.class_id)].filter(Boolean).join(", ")}
            </p>
            {e.syllabus && <p className="mt-3 text-sm leading-relaxed whitespace-pre-wrap break-words">{e.syllabus}</p>}
            <div className="mt-auto pt-4">
              <Button size="sm" variant="outline" className={cn(next && "bg-ink text-hue hover:bg-ink/85")} asChild>
                <a href={`/study?q=${encodeURIComponent(e.course_code || e.subject)}`}>Notes and past papers</a>
              </Button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function inviteLink(code: string) {
  return `${window.location.origin}/exams?join=${code}`;
}

function ClassCard({ item, onManage }: { item: MyClass; onManage: () => void }) {
  const { toast } = useApp();
  async function share() {
    const url = inviteLink(item.joinCode);
    if (navigator.share) {
      await navigator.share({ title: item.name, text: `Join ${item.name} on Cadence to get our exam dates.`, url }).catch(() => {});
    } else {
      await navigator.clipboard.writeText(url).then(
        () => toast("Invite link copied", "success"),
        () => toast("Could not copy", "error", url)
      );
    }
  }
  return (
    <Card>
      <div className="flex items-start justify-between gap-2">
        <h2 className="min-w-0 text-xl break-words">{item.name}</h2>
        <Badge>{ROLE_LABEL[item.role]}</Badge>
      </div>
      <p className="mt-3 text-sm text-muted-foreground">Class code</p>
      <p className="select-all num mt-1 text-3xl tracking-wide">{item.joinCode}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button size="sm" onClick={() => void share()}>
          <Share2 className="size-4" /> Invite
        </Button>
        <Button size="sm" variant="outline" onClick={onManage}>
          <Users className="size-4" /> People
        </Button>
      </div>
    </Card>
  );
}

function ClassStart({ initialCode, onDone }: { initialCode: string; onDone: () => void }) {
  const supabase = useMemo(() => createClient(), []);
  const { toast } = useApp();
  const [code, setCode] = useState(initialCode);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function call(fn: "join_class" | "create_class", args: Record<string, string>) {
    setBusy(true);
    setError(null);
    const { data, error: failed } = await supabase.rpc(fn, args);
    setBusy(false);
    const problem = failed ? "That did not work. Check your connection and try again." : (data?.error as string | undefined);
    if (problem) return setError(problem);
    toast(fn === "join_class" ? `You joined ${data.name}` : `${data.name} is ready`, "success", fn === "create_class" ? "Share the invite so your class can join." : undefined);
    onDone();
  }

  return (
    <div className="flex flex-col gap-6">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void call("join_class", { p_code: code });
        }}
      >
        <label htmlFor="class-code" className="leading-snug">
          Join with your class code
        </label>
        <div className="mt-2 flex gap-2">
          <Input id="class-code" required value={code} onChange={(e) => setCode(e.target.value)} autoComplete="off" autoCapitalize="characters" spellCheck={false} className="uppercase" />
          <Button type="submit" disabled={busy || !code.trim()}>
            Join
          </Button>
        </div>
      </form>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void call("create_class", { p_name: name });
        }}
        className="border-t border-border pt-6"
      >
        <label htmlFor="class-name" className="leading-snug">
          Or start your class
        </label>
        <p className="text-sm text-muted-foreground">You can add exams, and choose others who can.</p>
        <div className="mt-2 flex gap-2">
          <Input id="class-name" required minLength={2} maxLength={80} value={name} onChange={(e) => setName(e.target.value)} placeholder="CSE K2, 2025 batch" />
          <Button type="submit" variant="outline" disabled={busy || name.trim().length < 2}>
            Create
          </Button>
        </div>
      </form>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

interface DraftRow {
  key: string;
  subject: string;
  code: string;
  date: string;
  start: string;
  end: string;
  venue: string;
}

const emptyRow = (subject = "", code = ""): DraftRow => ({ key: crypto.randomUUID(), subject, code, date: "", start: "", end: "", venue: "" });

function examError(error: { code?: string; message: string }): string {
  if (error.code === "23505") return "One of these is already set for your class. Edit that entry instead.";
  if (error.code === "42501") return "Only the class owner and reps can change exams.";
  if (error.code === "23514") return "Check the times. An exam must end after it starts.";
  return error.message;
}

function AddExams({ classes, onDone }: { classes: MyClass[]; onDone: () => void }) {
  const { user, toast } = useApp();
  const supabase = useMemo(() => createClient(), []);
  const [classId, setClassId] = useState(classes[0]?.id ?? "");
  const [examName, setExamName] = useState("CT1");
  const [rows, setRows] = useState<DraftRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Start from the rep's own courses, so most of the typing is already done. No row shows until they are here, or typing would be lost.
  useEffect(() => {
    if (!user) return;
    let live = true;
    void supabase
      .from("student_enrollments")
      .select("course_code,course_title,term")
      .eq("user_id", user.id)
      .eq("is_active", true)
      .then(({ data }) => {
        const courses = [...new Map(currentTermCourses(data ?? [], getTodayIsoIST()).map((c) => [c.course_code as string, c])).values()];
        if (live) setRows(courses.length ? courses.map((c) => emptyRow(c.course_title || c.course_code, c.course_code)) : [emptyRow()]);
      });
    return () => {
      live = false;
    };
  }, [supabase, user]);

  const set = (key: string, change: Partial<DraftRow>) => setRows((prev) => prev.map((r) => (r.key === key ? { ...r, ...change } : r)));
  const ready = rows.filter((r) => r.date && r.subject.trim());

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (ready.some((r) => r.end && (!r.start || r.end <= r.start))) return setError("Check the times. An exam must end after it starts.");
    setBusy(true);
    setError(null);
    const { error: failed } = await supabase.from("class_exams").insert(
      ready.map((r) => ({
        class_id: classId,
        exam_name: examName.trim(),
        subject: r.subject.trim(),
        course_code: r.code.trim().slice(0, 20) || null,
        exam_date: r.date,
        start_time: r.start || null,
        end_time: r.end || null,
        venue: r.venue.trim() || null,
      }))
    );
    setBusy(false);
    if (failed) return setError(examError(failed));
    toast(`${ready.length} ${ready.length === 1 ? "exam" : "exams"} added for the class`, "success");
    onDone();
  }

  return (
    <form onSubmit={submit}>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {classes.length > 1 && (
          <label className="text-sm text-muted-foreground">
            Class
            <Select value={classId} onChange={(e) => setClassId(e.target.value)} className="mt-1.5">
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </label>
        )}
        <label className="text-sm text-muted-foreground">
          Exam
          <Input required maxLength={60} list="exam-names" value={examName} onChange={(e) => setExamName(e.target.value)} className="mt-1.5" />
          <datalist id="exam-names">
            {EXAM_NAMES.map((n) => (
              <option key={n} value={n} />
            ))}
          </datalist>
        </label>
      </div>
      <div className="mt-4 flex flex-col gap-3">
        {rows.length === 0 && <Skeleton className="h-48" />}
        {rows.map((r, i) => (
          <fieldset key={r.key} className="rounded-2xl bg-foreground/[0.04] p-4">
            <legend className="sr-only">Exam {i + 1}</legend>
            <label className="block text-sm text-muted-foreground">
              Subject
              <Input maxLength={160} value={r.subject} onChange={(e) => set(r.key, { subject: e.target.value })} className="mt-1.5" />
            </label>
            <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
              <label className="col-span-2 text-sm text-muted-foreground sm:col-span-1">
                Date
                <Input
                  type="date"
                  value={r.date}
                  onChange={(e) => {
                    // Later rows start with the same times, which most cycle tests share.
                    const earlier = rows.slice(0, i).reverse().find((x) => x.date && x.start);
                    set(r.key, { date: e.target.value, ...(!r.start && earlier ? { start: earlier.start, end: earlier.end } : {}) });
                  }}
                  className="mt-1.5"
                />
              </label>
              <label className="text-sm text-muted-foreground">
                Starts
                <Input type="time" value={r.start} onChange={(e) => set(r.key, { start: e.target.value })} className="mt-1.5" />
              </label>
              <label className="text-sm text-muted-foreground">
                Ends
                <Input type="time" value={r.end} onChange={(e) => set(r.key, { end: e.target.value })} className="mt-1.5" />
              </label>
              <label className="col-span-2 text-sm text-muted-foreground sm:col-span-1">
                Room
                <Input maxLength={120} value={r.venue} onChange={(e) => set(r.key, { venue: e.target.value })} className="mt-1.5" />
              </label>
            </div>
          </fieldset>
        ))}
      </div>
      <Button variant="ghost" className="mt-2" onClick={() => setRows((p) => [...p, emptyRow()])}>
        <Plus className="size-4" /> Another subject
      </Button>
      {error && (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {error}
        </p>
      )}
      <Button type="submit" size="lg" className="mt-3 w-full" disabled={busy || !ready.length || !examName.trim()}>
        {ready.length ? `Add ${ready.length} ${ready.length === 1 ? "exam" : "exams"} for the class` : "Choose a date to add"}
      </Button>
    </form>
  );
}

function EditExam({ exam, onDone }: { exam: ClassExam; onDone: () => void }) {
  const { toast } = useApp();
  const supabase = useMemo(() => createClient(), []);
  const [form, setForm] = useState({
    exam_name: exam.exam_name,
    subject: exam.subject,
    exam_date: exam.exam_date,
    start_time: exam.start_time?.slice(0, 5) ?? "",
    end_time: exam.end_time?.slice(0, 5) ?? "",
    venue: exam.venue ?? "",
    syllabus: exam.syllabus ?? "",
  });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const bind = (key: keyof typeof form) => ({
    value: form[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm((f) => ({ ...f, [key]: e.target.value })),
    className: "mt-1.5",
  });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (form.end_time && (!form.start_time || form.end_time <= form.start_time)) return setError("Check the times. An exam must end after it starts.");
    setBusy(true);
    const { data, error: failed } = await supabase
      .from("class_exams")
      .update({
        ...form,
        exam_name: form.exam_name.trim(),
        subject: form.subject.trim(),
        start_time: form.start_time || null,
        end_time: form.end_time || null,
        venue: form.venue.trim() || null,
        syllabus: form.syllabus.trim() || null,
      })
      .eq("id", exam.id)
      .select("id");
    setBusy(false);
    if (failed) return setError(examError(failed));
    if (!data?.length) return setError("This exam was removed, or you are no longer a rep.");
    toast("Updated for the whole class", "success");
    onDone();
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-3">
        <label className="text-sm text-muted-foreground">Exam<Input required maxLength={60} {...bind("exam_name")} /></label>
        <label className="text-sm text-muted-foreground">Date<Input required type="date" {...bind("exam_date")} /></label>
      </div>
      <label className="block text-sm text-muted-foreground">Subject<Input required maxLength={160} {...bind("subject")} /></label>
      <div className="grid grid-cols-2 gap-3">
        <label className="text-sm text-muted-foreground">Starts<Input type="time" {...bind("start_time")} /></label>
        <label className="text-sm text-muted-foreground">Ends<Input type="time" {...bind("end_time")} /></label>
      </div>
      <label className="block text-sm text-muted-foreground">Room<Input maxLength={120} {...bind("venue")} /></label>
      <label className="block text-sm text-muted-foreground">Syllabus<Textarea maxLength={2000} placeholder="Units 1 and 2" {...bind("syllabus")} /></label>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Button type="submit" className="w-full" disabled={busy}>Save for the class</Button>
    </form>
  );
}

interface Person {
  user_id: string;
  full_name: string;
  role: ClassRole;
}

function ManageClass({ item, onLeft, onChanged }: { item: MyClass; onLeft: () => void; onChanged: () => void }) {
  const { user, toast } = useApp();
  const supabase = useMemo(() => createClient(), []);
  const [people, setPeople] = useState<Person[] | null>(null);
  const [code, setCode] = useState(item.joinCode);
  const [leaving, setLeaving] = useState(false);
  const owner = item.role === "owner";

  const load = React.useCallback(async () => {
    const { data, error } = await supabase.rpc("class_roster", { p_class_id: item.id });
    if (error) toast("People did not load", "error");
    setPeople((data ?? []) as Person[]);
  }, [supabase, item.id, toast]);
  useEffect(() => void load(), [load]);

  async function run(fn: string, args: Record<string, string>): Promise<{ join_code?: string } | null> {
    const { data, error } = await supabase.rpc(fn, args);
    const problem = error ? "Check your connection and try again." : data?.error;
    if (problem) {
      toast("Nothing changed", "error", problem);
      return null;
    }
    return data;
  }

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="select-all num text-3xl tracking-wide">{code}</span>
        <Button size="sm" variant="ghost" onClick={() => void navigator.clipboard.writeText(inviteLink(code)).then(() => toast("Invite link copied", "success"))}>
          <Copy className="size-4" /> Copy invite
        </Button>
        {owner && (
          <Button
            size="sm"
            variant="ghost"
            onClick={() =>
              void run("reset_class_code", { p_class_id: item.id }).then((d) => {
                if (!d?.join_code) return;
                setCode(d.join_code);
                toast("New code set", "success", "The old code no longer works.");
                onChanged();
              })
            }
          >
            New code
          </Button>
        )}
      </div>
      <h3 className="mt-6 text-xl">People {people ? `(${people.length})` : ""}</h3>
      {!people && <Skeleton className="mt-2 h-24" />}
      <ul className="mt-1 max-h-[45dvh] divide-y divide-border overflow-y-auto">
        {people?.map((p) => (
          <li key={p.user_id} className="flex min-h-14 items-center gap-2 py-1.5">
            <span className="min-w-0 flex-1 truncate text-sm font-medium">
              {p.full_name}
              {p.user_id === user?.id && " (you)"}
            </span>
            {owner && p.role !== "owner" ? (
              <Select
                aria-label={`Role for ${p.full_name}`}
                value={p.role}
                onChange={(e) => void run("set_class_role", { p_class_id: item.id, p_user_id: p.user_id, p_role: e.target.value }).then(load)}
                
              >
                <option value="member">Student</option>
                <option value="rep">Rep, can add exams</option>
                <option value="removed">Remove from class</option>
              </Select>
            ) : (
              <Badge>{ROLE_LABEL[p.role]}</Badge>
            )}
          </li>
        ))}
      </ul>
      <div className="mt-4 border-t border-border pt-4">
        {leaving ? (
          <div>
            <p className="text-sm">
              {people?.length === 1
                ? "You are the only one here, so leaving deletes the class and its exams."
                : owner
                  ? "Leaving passes the class to a rep, or to whoever joined first."
                  : "Its exams will leave your calendar."}
            </p>
            <div className="mt-3 flex gap-2">
              <Button variant="destructive" onClick={() => void run("leave_class", { p_class_id: item.id }).then((d) => d && onLeft())}>
                Leave class
              </Button>
              <Button variant="outline" onClick={() => setLeaving(false)}>
                Stay
              </Button>
            </div>
          </div>
        ) : (
          <Button variant="ghost" onClick={() => setLeaving(true)}>
            Leave class
          </Button>
        )}
      </div>
    </div>
  );
}
