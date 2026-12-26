"use client";

import React, { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button, Input, Select, Switch, Textarea } from "@/components/ui";
import type { BookingQuestion } from "@/lib/booking";
import { cn } from "@/lib/utils";

export interface MeetingType {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  duration_minutes: number;
  kind: "one_on_one" | "group" | "collective" | "one_time";
  max_attendees: number;
  location_value: string;
  buffer_before_min: number;
  buffer_after_min: number;
  min_notice_min: number;
  daily_limit: number | null;
  booking_window_days: number;
  visibility: "public" | "private" | "unlisted";
  color: string;
  invitee_questions: BookingQuestion[];
  /** Missing until the database has the booking update. */
  requires_approval?: boolean;
  is_active: boolean;
}

export type MeetingTypeDraft = Omit<MeetingType, "id" | "is_active">;

export const COLORS = [["Violet", "#8f8dff"], ["Green", "#47f55a"], ["Yellow", "#ffe14d"], ["Pink", "#ff8ae2"], ["Blue", "#5cc8ff"], ["Coral", "#ff8f6b"]] as const;

export const NEW_MEETING_TYPE: MeetingTypeDraft = {
  title: "",
  slug: "",
  description: "",
  duration_minutes: 30,
  kind: "one_on_one",
  max_attendees: 1,
  location_value: "SRM KTR, Java Green",
  buffer_before_min: 0,
  buffer_after_min: 10,
  min_notice_min: 60,
  daily_limit: null,
  booking_window_days: 30,
  visibility: "public",
  color: COLORS[0][1],
  invitee_questions: [],
  requires_approval: false,
};

export const toSlug = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+/, "")
    .slice(0, 48)
    .replace(/-+$/, "");

function Field({ label, hint, className, children }: { label: string; hint?: string; className?: string; children: React.ReactNode }) {
  return (
    <label className={cn("flex min-w-0 flex-col justify-end gap-2 text-sm text-muted-foreground", className)}>
      {label}
      {children}
      {hint && <span className="text-xs">{hint}</span>}
    </label>
  );
}

const NOTICE = [[0, "None"], [60, "1 hour"], [240, "4 hours"], [720, "12 hours"], [1440, "1 day"], [2880, "2 days"], [10080, "1 week"]] as const;
const WINDOW = [[7, "1 week"], [14, "2 weeks"], [30, "30 days"], [60, "60 days"], [90, "90 days"], [180, "180 days"]] as const;

/** A list of usual choices that also keeps a value set some other way. */
function Pick({ value, options, unit, onChange }: { value: number; options: ReadonlyArray<readonly [number, string]>; unit: string; onChange: (n: number) => void }) {
  return (
    <Select value={value} onChange={(e) => onChange(Number(e.target.value))}>
      {!options.some(([n]) => n === value) && <option value={value}>{`${value} ${unit}`}</option>}
      {options.map(([n, label]) => (
        <option key={n} value={n}>{label}</option>
      ))}
    </Select>
  );
}

/** Makes or edits one kind of meeting people can book. */
export function MeetingTypeForm({ start, saving, saveLabel, onSave, onCancel }: { start: MeetingTypeDraft; saving: boolean; saveLabel: string; onSave: (draft: MeetingTypeDraft) => void; onCancel: () => void }) {
  const [form, setForm] = useState(start);
  const set = (part: Partial<MeetingTypeDraft>) => setForm((f) => ({ ...f, ...part }));
  const setQuestion = (i: number, part: Partial<BookingQuestion>) => set({ invitee_questions: form.invitee_questions.map((q, j) => (j === i ? { ...q, ...part } : q)) });

  function submit(e: React.FormEvent) {
    e.preventDefault();
    onSave({
      ...form,
      title: form.title.trim(),
      description: (form.description ?? "").trim(),
      slug: toSlug(form.slug || form.title) || `meeting-${Date.now()}`,
      location_value: form.location_value.trim() || "SRM KTR Campus",
      max_attendees: form.kind === "group" ? Math.max(2, form.max_attendees) : 1,
      invitee_questions: form.invitee_questions.map((q) => ({ ...q, label: q.label.trim() })).filter((q) => q.label),
    });
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-5">
      <Field label="Title">
        <Input required minLength={2} maxLength={80} placeholder="30 minute doubt session" value={form.title} onChange={(e) => set({ title: e.target.value })} />
      </Field>
      <Field label="What it is for">
        <Textarea maxLength={600} placeholder="What should people bring?" value={form.description ?? ""} onChange={(e) => set({ description: e.target.value })} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Minutes">
          <Input type="number" inputMode="numeric" min={10} max={480} required value={form.duration_minutes || ""} onChange={(e) => set({ duration_minutes: Number(e.target.value) })} />
        </Field>
        <Field label="Who comes">
          <Select value={form.kind} onChange={(e) => set({ kind: e.target.value as MeetingType["kind"], max_attendees: e.target.value === "group" ? Math.max(5, form.max_attendees) : 1 })}>
            <option value="one_on_one">One person</option>
            <option value="group">A group</option>
            {form.kind === "one_time" && <option value="one_time">One time</option>}
            {form.kind === "collective" && <option value="collective">Several hosts</option>}
          </Select>
        </Field>
        {form.kind === "group" && (
          <Field label="Seats at each time" className="col-span-2">
            <Input type="number" inputMode="numeric" min={2} max={200} required value={form.max_attendees || ""} onChange={(e) => set({ max_attendees: Number(e.target.value) })} />
          </Field>
        )}
      </div>
      <Field label="Place, video link or phone number">
        <Input maxLength={300} value={form.location_value} onChange={(e) => set({ location_value: e.target.value })} />
      </Field>

      <fieldset className="min-w-0 border-t border-border pt-5">
        <legend className="float-left mb-4 w-full text-lg text-foreground">When people can book</legend>
        <div className="clear-both grid grid-cols-2 gap-3">
          <Field label="Notice you need">
            <Pick value={form.min_notice_min} options={NOTICE} unit="minutes" onChange={(n) => set({ min_notice_min: n })} />
          </Field>
          <Field label="How far ahead">
            <Pick value={form.booking_window_days} options={WINDOW} unit="days" onChange={(n) => set({ booking_window_days: n })} />
          </Field>
          <Field label="Gap before, minutes">
            <Input type="number" inputMode="numeric" min={0} max={120} value={form.buffer_before_min} onChange={(e) => set({ buffer_before_min: Number(e.target.value) })} />
          </Field>
          <Field label="Gap after, minutes">
            <Input type="number" inputMode="numeric" min={0} max={120} value={form.buffer_after_min} onChange={(e) => set({ buffer_after_min: Number(e.target.value) })} />
          </Field>
          <Field label="Most in a day">
            <Input type="number" inputMode="numeric" min={1} placeholder="No limit" value={form.daily_limit ?? ""} onChange={(e) => set({ daily_limit: e.target.value ? Number(e.target.value) : null })} />
          </Field>
          <Field label="Who can see it">
            <Select value={form.visibility} onChange={(e) => set({ visibility: e.target.value as MeetingType["visibility"] })}>
              <option value="public">Everyone</option>
              <option value="unlisted">Only with the link</option>
              <option value="private">One-time links only</option>
            </Select>
          </Field>
        </div>
        <label className="mt-4 flex min-h-12 cursor-pointer items-center justify-between gap-4">
          <span>
            I accept each request first
            <span className="block text-sm text-muted-foreground">The time is held until you answer.</span>
          </span>
          <Switch checked={Boolean(form.requires_approval)} onCheckedChange={(on) => set({ requires_approval: on })} />
        </label>
      </fieldset>

      <fieldset className="min-w-0 border-t border-border pt-5">
        <legend className="float-left mb-1 w-full text-lg text-foreground">Questions to ask</legend>
        <p className="clear-both text-sm text-muted-foreground">Name and email are always asked.</p>
        <div className="mt-3 flex flex-col gap-3">
          {form.invitee_questions.map((q, i) => (
            <div key={q.id} className="rounded-2xl bg-foreground/[0.04] p-3">
              <div className="flex items-center gap-1">
                <Input required maxLength={160} aria-label={`Question ${i + 1}`} placeholder="Which unit are you stuck on?" value={q.label} onChange={(e) => setQuestion(i, { label: e.target.value })} />
                <Button type="button" variant="ghost" size="icon" aria-label={`Remove question ${i + 1}`} onClick={() => set({ invitee_questions: form.invitee_questions.filter((_, j) => j !== i) })}>
                  <Trash2 />
                </Button>
              </div>
              <label className="mt-1 flex min-h-11 cursor-pointer items-center gap-3 pl-1 text-sm">
                <Switch checked={q.required} onCheckedChange={(on) => setQuestion(i, { required: on })} />
                They must answer
              </label>
            </div>
          ))}
          {form.invitee_questions.length < 8 && (
            <Button type="button" variant="outline" className="self-start" onClick={() => set({ invitee_questions: [...form.invitee_questions, { id: crypto.randomUUID().slice(0, 8), label: "", required: false }] })}>
              <Plus /> Add a question
            </Button>
          )}
        </div>
      </fieldset>

      <div className="grid grid-cols-1 gap-5 border-t border-border pt-5 sm:grid-cols-2 sm:gap-3">
        <Field label="End of the link" hint={`Ends in /${toSlug(form.slug || form.title) || "your-title"}`}>
          <Input maxLength={48} placeholder={toSlug(form.title) || "your-title"} value={form.slug} onChange={(e) => set({ slug: e.target.value })} />
        </Field>
        <div>
          <p className="mb-2 text-sm text-muted-foreground">Colour</p>
          <div className="flex">
            {COLORS.map(([name, c]) => (
              <button key={c} type="button" onClick={() => set({ color: c })} aria-pressed={form.color === c} aria-label={name} className="flex h-12 min-w-9 flex-1 cursor-pointer items-center justify-center">
                <span className={cn("size-7 rounded-full ring-offset-3 ring-offset-popover", form.color === c && "ring-2 ring-foreground")} style={{ backgroundColor: c }} />
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="flex justify-end gap-2 pt-1">
        <Button type="button" variant="ghost" onClick={onCancel}>Cancel</Button>
        <Button type="submit" disabled={saving}>{saveLabel}</Button>
      </div>
    </form>
  );
}
