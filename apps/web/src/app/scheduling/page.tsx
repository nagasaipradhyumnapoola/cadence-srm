"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { Check, Code, Copy, ExternalLink, Link2, MoreHorizontal, Pencil, Plus, QrCode, Share2, Trash2 } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { MeetingTypeForm, NEW_MEETING_TYPE, type MeetingType, type MeetingTypeDraft } from "@/components/meeting-type-form";
import { useApp } from "@/components/providers";
import { Badge, Button, Card, EmptyState, Modal, PageHeader, Skeleton, Textarea } from "@/components/ui";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { typeHue } from "@/lib/hue";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

const UPDATE_NEEDED = "This choice needs the newest database update.";

export default function SchedulingPage() {
  const { user, profile, toast } = useApp();
  const supabase = useMemo(() => createClient(), []);
  const [items, setItems] = useState<MeetingType[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<{ id: string | null; draft: MeetingTypeDraft } | null>(null);
  const [saving, setSaving] = useState(false);
  const [qrItem, setQrItem] = useState<MeetingType | null>(null);
  const [embedItem, setEmbedItem] = useState<MeetingType | null>(null);
  const [removing, setRemoving] = useState<MeetingType | null>(null);
  const [oneTimeUrl, setOneTimeUrl] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!user) return;
    const { data, error } = await supabase.from("event_types").select("*").eq("owner_id", user.id).order("created_at", { ascending: false });
    if (error) toast("Booking links did not load", "error", "Check your connection and try again.");
    else setItems((data as MeetingType[]).map((t) => ({ ...t, invitee_questions: Array.isArray(t.invitee_questions) ? t.invitee_questions : [] })));
    setLoading(false);
  }, [supabase, user, toast]);

  useEffect(() => {
    void load();
  }, [load]);

  const origin = typeof window === "undefined" ? "" : window.location.origin;
  const pageUrl = `${origin}/u/${profile?.handle || "me"}`;
  const linkTo = (t: MeetingType) => `${pageUrl}/${t.slug}`;
  const embedCode = (t: MeetingType) => `<iframe src="${linkTo(t)}" title="Book: ${t.title.replace(/"/g, "&quot;")}" width="100%" height="900" style="border:0;border-radius:24px"></iframe>`;

  function copy(id: string, text: string, done = "Link copied") {
    void navigator.clipboard?.writeText(text);
    setCopiedId(id);
    toast(done, "success");
    setTimeout(() => setCopiedId(null), 1800);
  }

  async function share(t: MeetingType) {
    const text = `Pick a time for ${t.title}: ${linkTo(t)}`;
    if (navigator.share) await navigator.share({ text }).catch(() => undefined);
    else copy(t.id, text, "Message copied");
  }

  async function save(draft: MeetingTypeDraft) {
    if (!user || !editing) return;
    setSaving(true);
    const { requires_approval, ...rest } = draft;
    const known = items.some((t) => t.requires_approval !== undefined);
    // An older database has no approval column, so it is only sent when it exists or is asked for.
    const row = known || requires_approval ? { ...rest, requires_approval } : rest;
    const { error } = editing.id ? await supabase.from("event_types").update(row).eq("id", editing.id) : await supabase.from("event_types").insert({ ...row, owner_id: user.id });
    setSaving(false);
    if (error) {
      toast("Not saved", "error", error.code === "23505" ? "You already use that link ending. Change it." : error.code === "PGRST204" ? UPDATE_NEEDED : error.message);
      return;
    }
    toast(editing.id ? "Saved" : "Meeting type created", "success");
    setEditing(null);
    void load();
  }

  function duplicate(t: MeetingType) {
    const { id: _id, is_active: _on, ...draft } = pick(t);
    let slug = `${t.slug.slice(0, 40)}-copy`;
    for (let n = 2; items.some((x) => x.slug === slug); n++) slug = `${t.slug.slice(0, 40)}-copy-${n}`;
    setEditing({ id: null, draft: { ...draft, title: `${t.title} copy`, slug } });
  }

  async function oneTimeLink(t: MeetingType) {
    if (!user) return;
    const token = crypto.randomUUID().replace(/-/g, "").slice(0, 20);
    const { error } = await supabase.from("one_time_links").insert({ event_type_id: t.id, owner_id: user.id, token, expires_at: new Date(Date.now() + 7 * 86400000).toISOString() });
    if (error) {
      toast("Link not made", "error", error.message);
      return;
    }
    const url = `${linkTo(t)}?token=${token}`;
    setOneTimeUrl(url);
    copy("otl", url, "One-time link copied. It works for 7 days.");
  }

  async function toggleActive(t: MeetingType) {
    const { error } = await supabase.from("event_types").update({ is_active: !t.is_active }).eq("id", t.id);
    if (error) toast("Not changed", "error", error.message);
    else void load();
  }

  async function remove(t: MeetingType) {
    const { error } = await supabase.from("event_types").delete().eq("id", t.id);
    setRemoving(null);
    if (error) {
      toast("Not deleted", "error", error.message);
      return;
    }
    toast("Deleted", "success");
    void load();
  }

  const create = () => setEditing({ id: null, draft: NEW_MEETING_TYPE });

  return (
    <AppShell>
      <PageHeader
        title="Booking links"
        subtitle="Send a link. People pick a time when you are free."
        actions={
          <Button onClick={create}>
            <Plus /> New meeting type
          </Button>
        }
      />

      {profile && (
        <Card className="mb-8 flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between sm:p-7">
          <div className="min-w-0">
            <p className="text-sm text-muted-foreground">Everything you offer, on one page</p>
            <p className="mt-1 text-xl break-all sm:text-2xl">/u/{profile.handle}</p>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" asChild>
              <a href={`/u/${profile.handle}`} target="_blank" rel="noreferrer">
                Open <ExternalLink />
              </a>
            </Button>
            <Button onClick={() => copy("hub", pageUrl)}>
              {copiedId === "hub" ? <Check /> : <Copy />} Copy
            </Button>
          </div>
        </Card>
      )}

      {oneTimeUrl && (
        <Card className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <span className="min-w-0 text-sm break-all">This link works once: {oneTimeUrl}</span>
          <Button size="sm" onClick={() => copy("otl", oneTimeUrl)}>Copy again</Button>
        </Card>
      )}

      {loading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Skeleton className="h-44" />
          <Skeleton className="h-44" />
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          icon={<Link2 />}
          title="No meeting types yet"
          description="Make one, like a 15 minute doubt session, and share its link."
          action={<Button onClick={create}><Plus /> New meeting type</Button>}
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {items.map((t) => (
            <Card key={t.id} style={typeHue(t)} className={cn("flex flex-col justify-between", t.is_active && "tint")}>
              <div>
                <div className="flex items-start justify-between gap-3">
                  <h2 className="min-w-0 text-2xl break-words">{t.title}</h2>
                  <Badge variant={t.is_active ? "success" : "outline"}>{t.is_active ? "Active" : "Paused"}</Badge>
                </div>
                {t.description && <p className="mt-3 leading-relaxed">{t.description}</p>}
                <p className="mt-3 text-sm leading-relaxed break-words text-muted-foreground">
                  {[
                    `${t.duration_minutes} minutes`,
                    t.location_value,
                    t.kind === "group" ? `${t.max_attendees} seats` : null,
                    t.visibility === "private" ? "one-time links only" : t.visibility === "unlisted" ? "only with the link" : null,
                    t.requires_approval ? "you accept each one" : null,
                    t.invitee_questions.length ? `${t.invitee_questions.length} question${t.invitee_questions.length > 1 ? "s" : ""}` : null,
                  ]
                    .filter(Boolean)
                    .join(", ")}
                </p>
              </div>

              <div className="mt-6 flex flex-wrap items-center gap-2">
                <Button onClick={() => copy(t.id, linkTo(t))}>
                  {copiedId === t.id ? <Check /> : <Copy />} Copy link
                </Button>
                <Button variant="outline" onClick={() => setEditing({ id: t.id, draft: (({ id: _id, is_active: _on, ...d }) => d)(pick(t)) })}>
                  <Pencil /> Edit
                </Button>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="outline" size="icon" aria-label={`More for ${t.title}`}>
                      <MoreHorizontal />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="min-w-52">
                    <DropdownMenuItem onSelect={() => void share(t)}><Share2 /> Share</DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => setQrItem(t)}><QrCode /> QR code</DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => void oneTimeLink(t)}><Link2 /> One-time link</DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => setEmbedItem(t)}><Code /> Put on a website</DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => duplicate(t)}><Copy /> Make a copy</DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => void toggleActive(t)}><Check /> {t.is_active ? "Pause" : "Resume"}</DropdownMenuItem>
                    <DropdownMenuItem variant="destructive" onSelect={() => setRemoving(t)}><Trash2 /> Delete</DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal open={Boolean(editing)} onClose={() => setEditing(null)} title={editing?.id ? "Edit meeting type" : "New meeting type"}>
        {editing && (
          <MeetingTypeForm
            key={editing.id ?? editing.draft.slug}
            start={editing.draft}
            saving={saving}
            saveLabel={editing.id ? "Save" : "Create meeting type"}
            onSave={(d) => void save(d)}
            onCancel={() => setEditing(null)}
          />
        )}
      </Modal>

      <Modal open={Boolean(qrItem)} onClose={() => setQrItem(null)} title={qrItem?.title || "QR code"} description="Scan it with a phone camera to open the booking page.">
        {qrItem && (
          <div className="flex flex-col items-center gap-4 py-2">
            <div className="rounded-2xl bg-white p-4">
              <QRCodeSVG value={linkTo(qrItem)} size={196} />
            </div>
            <p className="text-center text-sm break-all text-muted-foreground">{linkTo(qrItem)}</p>
            <Button onClick={() => copy("qr", linkTo(qrItem))}><Copy /> Copy link</Button>
          </div>
        )}
      </Modal>

      <Modal open={Boolean(embedItem)} onClose={() => setEmbedItem(null)} title="Put it on a website" description="Paste this code into your club or project page. The booking page shows inside it.">
        {embedItem && (
          <div className="flex flex-col gap-4">
            <Textarea readOnly aria-label="Code to paste" className="min-h-32 text-sm" value={embedCode(embedItem)} onFocus={(e) => e.target.select()} />
            <Button className="self-end" onClick={() => copy("embed", embedCode(embedItem), "Code copied")}><Copy /> Copy code</Button>
          </div>
        )}
      </Modal>

      <Modal open={Boolean(removing)} onClose={() => setRemoving(null)} title={`Delete ${removing?.title ?? "this"}?`} description="Its link stops working. Meetings already booked stay, but guests can no longer move them.">
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="ghost" onClick={() => setRemoving(null)}>Keep it</Button>
          <Button variant="destructive" onClick={() => removing && void remove(removing)}>Delete</Button>
        </div>
      </Modal>
    </AppShell>
  );
}

/** Only the fields the form edits, so nothing else is written back. */
function pick(t: MeetingType): MeetingType {
  return {
    id: t.id,
    is_active: t.is_active,
    title: t.title,
    slug: t.slug,
    description: t.description,
    duration_minutes: t.duration_minutes,
    kind: t.kind,
    max_attendees: t.max_attendees,
    location_value: t.location_value,
    buffer_before_min: t.buffer_before_min,
    buffer_after_min: t.buffer_after_min,
    min_notice_min: t.min_notice_min,
    daily_limit: t.daily_limit,
    booking_window_days: t.booking_window_days,
    visibility: t.visibility,
    color: t.color,
    invitee_questions: t.invitee_questions,
    requires_approval: t.requires_approval,
  };
}
