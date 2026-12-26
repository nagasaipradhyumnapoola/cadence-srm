"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Copy, Plus, Trash2 } from "lucide-react";
import { getTodayIsoIST } from "@cadence/shared";
import { useApp } from "@/components/providers";
import { Button, Card, Input, Modal, Section } from "@/components/ui";
import { createClient } from "@/lib/supabase/client";
import { formatDay, formatIstTime, istDate } from "@/lib/utils";

interface PollRow {
  id: string;
  token: string;
  title: string;
  options: string[];
  chosen_at: string | null;
  votes: Array<{ name: string; picks: string[] }>;
}

const when = (iso: string) => `${formatDay(istDate(iso))}, ${formatIstTime(iso)}`;
const blank = () => {
  const tomorrow = getTodayIsoIST(new Date(Date.now() + 86400000));
  return { title: "", location: "", duration: 30, times: [`${tomorrow}T17:00`, `${tomorrow}T18:00`] };
};

/** Offer a few times, see who can come to each, then turn one into a meeting. */
export function Polls({ open, onOpen, onClose, onMeeting }: { open: boolean; onOpen: () => void; onClose: () => void; onMeeting: () => void }) {
  const { user, toast } = useApp();
  const supabase = useMemo(() => createClient(), []);
  const [polls, setPolls] = useState<PollRow[]>([]);
  const [form, setForm] = useState(blank);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!user) return;
    const { data } = await supabase.from("meeting_polls").select("id,token,title,options,chosen_at").is("chosen_at", null).order("created_at", { ascending: false }).limit(10);
    const rows = await Promise.all(
      (data ?? []).map(async (p) => {
        const { data: full } = await supabase.rpc("get_poll", { p_token: p.token });
        return { ...p, votes: full?.votes ?? [] } as PollRow;
      })
    );
    setPolls(rows);
  }, [supabase, user]);

  useEffect(() => {
    void load();
  }, [load]);

  const link = (p: { token: string }) => `${window.location.origin}/poll/${p.token}`;
  const copy = (p: { token: string }) => {
    void navigator.clipboard?.writeText(link(p));
    toast("Poll link copied", "success", "Paste it in your group.");
  };

  async function create(e: React.FormEvent) {
    e.preventDefault();
    const options = [...new Set(form.times.filter(Boolean).map((t) => new Date(`${t}:00+05:30`).toISOString()))].sort();
    if (options.length < 2) {
      toast("Add two different times", "error");
      return;
    }
    setBusy(true);
    const { data, error } = await supabase.from("meeting_polls").insert({ title: form.title.trim(), location: form.location.trim() || null, duration_minutes: form.duration, options }).select("token").single();
    setBusy(false);
    if (error) {
      toast("Poll not made", "error", /PGRST20|42P01/.test(error.code) ? "Polls need the newest database update." : error.message);
      return;
    }
    copy(data);
    setForm(blank());
    onClose();
    void load();
  }

  async function finish(p: PollRow, at: string) {
    const { data, error } = await supabase.rpc("finish_poll", { p_token: p.token, p_starts_at: at });
    if (error || data?.error) {
      toast("Not set", "error", data?.error ?? error?.message);
      return;
    }
    toast("Meeting added", "success", when(at));
    void load();
    onMeeting();
  }

  async function remove(p: PollRow) {
    const { error } = await supabase.from("meeting_polls").delete().eq("id", p.id);
    if (error) toast("Not removed", "error", error.message);
    void load();
  }

  return (
    <>
      {polls.length > 0 && (
        <Section title="Open polls" className="mb-10" action={<Button variant="ghost" onClick={onOpen}><Plus /> New poll</Button>}>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {polls.map((p) => {
              const count = (o: string) => p.votes.filter((v) => v.picks.some((x) => Date.parse(x) === Date.parse(o)));
              const best = Math.max(...p.options.map((o) => count(o).length));
              return (
                <Card key={p.id} className="flex flex-col gap-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="text-xl break-words">{p.title}</h3>
                      <p className="mt-1 text-sm text-muted-foreground">{p.votes.length === 1 ? "1 person voted" : `${p.votes.length} people voted`}</p>
                    </div>
                    <div className="flex shrink-0">
                      <Button variant="ghost" size="icon" aria-label={`Copy the link to ${p.title}`} onClick={() => copy(p)}><Copy /></Button>
                      <Button variant="ghost" size="icon" aria-label={`Delete ${p.title}`} onClick={() => void remove(p)}><Trash2 /></Button>
                    </div>
                  </div>
                  <ul className="flex flex-col gap-2">
                    {p.options.map((o) => {
                      const yes = count(o);
                      return (
                        <li key={o} className="flex items-center justify-between gap-3 rounded-xl bg-foreground/[0.04] py-1.5 pr-1.5 pl-4">
                          <div className="min-w-0">
                            <p className={yes.length === best && best > 0 ? "text-(--primary-ink)" : undefined}>{when(o)}</p>
                            <p className="truncate text-sm text-muted-foreground">{yes.length ? yes.map((v) => v.name).join(", ") : "No one yet"}</p>
                          </div>
                          <Button size="sm" variant="outline" aria-label={`Pick ${when(o)}`} onClick={() => void finish(p, o)}>Pick</Button>
                        </li>
                      );
                    })}
                  </ul>
                </Card>
              );
            })}
          </div>
        </Section>
      )}

      <Modal open={open} onClose={onClose} title="Ask by poll" description="Offer a few times. People tick what works, without an account.">
        <form onSubmit={create} className="flex flex-col gap-4">
          <label className="flex flex-col gap-2 text-sm text-muted-foreground">
            What is it for
            <Input required minLength={2} maxLength={120} placeholder="Mini project meeting" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
          </label>
          <div className="grid grid-cols-[minmax(0,1fr)_6rem] gap-3">
            <label className="flex flex-col gap-2 text-sm text-muted-foreground">
              Place
              <Input maxLength={300} placeholder="Library, floor 2" value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} />
            </label>
            <label className="flex flex-col gap-2 text-sm text-muted-foreground">
              Minutes
              <Input type="number" inputMode="numeric" min={10} max={480} required value={form.duration || ""} onChange={(e) => setForm({ ...form, duration: Number(e.target.value) })} />
            </label>
          </div>
          <fieldset className="flex min-w-0 flex-col gap-2">
            <legend className="mb-2 text-sm text-muted-foreground">Times to offer, in India</legend>
            {form.times.map((t, i) => (
              <div key={i} className="flex items-center gap-1">
                <Input type="datetime-local" required aria-label={`Time ${i + 1}`} value={t} onChange={(e) => setForm({ ...form, times: form.times.map((x, j) => (j === i ? e.target.value : x)) })} />
                {form.times.length > 2 && (
                  <Button type="button" variant="ghost" size="icon" aria-label={`Remove time ${i + 1}`} onClick={() => setForm({ ...form, times: form.times.filter((_, j) => j !== i) })}><Trash2 /></Button>
                )}
              </div>
            ))}
            {form.times.length < 10 && (
              <Button type="button" variant="outline" className="self-start" onClick={() => setForm({ ...form, times: [...form.times, form.times.at(-1)!] })}><Plus /> Add a time</Button>
            )}
          </fieldset>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={busy}>Make poll and copy link</Button>
          </div>
        </form>
      </Modal>
    </>
  );
}
