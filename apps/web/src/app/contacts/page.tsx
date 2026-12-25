"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Users,
  Plus,
  Search,
  Star,
  CalendarPlus,
  Share2,
  MessageSquare,
  BellPlus,
  Trash2,
  StickyNote,
  Mail,
  Phone,
  Building2,
} from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { useApp } from "@/components/providers";
import { createClient } from "@/lib/supabase/client";
import { Button, Card, Badge, Input, Textarea, Modal, EmptyState, PageHeader, Skeleton } from "@/components/ui";
import { formatIstDateTime } from "@/lib/utils";

interface ContactRow {
  id: string;
  full_name: string;
  email: string | null;
  phone: string | null;
  relationship_category: string;
  department: string | null;
  club_or_group: string | null;
  notes: string | null;
  is_favorite: boolean;
  last_interaction_at: string | null;
}

const CATEGORIES = ["all", "classmate", "friend", "teammate", "faculty", "club_member", "mentor", "other"] as const;

export default function ContactsPage() {
  const { user, profile, toast } = useApp();
  const supabase = useMemo(() => createClient(), []);
  const [contacts, setContacts] = useState<ContactRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("all");
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [activeContact, setActiveContact] = useState<ContactRow | null>(null);
  const [notesList, setNotesList] = useState<Array<{ id: string; body: string; created_at: string }>>([]);
  const [followups, setFollowups] = useState<Array<{ id: string; title: string; due_at: string; status: string }>>([]);
  const [noteInput, setNoteInput] = useState("");
  const [followupInput, setFollowupInput] = useState("");
  const [msgInput, setMsgInput] = useState("");

  const [form, setForm] = useState({
    full_name: "",
    email: "",
    phone: "",
    relationship_category: "classmate",
    department: "CSE",
    club_or_group: "",
    notes: "",
  });

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    const { data } = await supabase
      .from("contacts")
      .select("*")
      .eq("owner_id", user.id)
      .order("is_favorite", { ascending: false })
      .order("full_name", { ascending: true });
    setContacts((data ?? []) as ContactRow[]);
    setLoading(false);
  }, [supabase, user]);

  useEffect(() => {
    void load();
  }, [load]);

  async function openProfile(c: ContactRow) {
    setActiveContact(c);
    const [nRes, fRes] = await Promise.all([
      supabase.from("contact_notes").select("*").eq("contact_id", c.id).order("created_at", { ascending: false }),
      supabase.from("contact_followups").select("*").eq("contact_id", c.id).order("due_at", { ascending: true }),
    ]);
    setNotesList((nRes.data ?? []) as Array<{ id: string; body: string; created_at: string }>);
    setFollowups((fRes.data ?? []) as Array<{ id: string; title: string; due_at: string; status: string }>);
  }

  async function createContact(e: React.FormEvent) {
    e.preventDefault();
    if (!user) return;
    const { error } = await supabase.from("contacts").insert({
      owner_id: user.id,
      full_name: form.full_name.trim(),
      email: form.email.trim() || null,
      phone: form.phone.trim() || null,
      relationship_category: form.relationship_category,
      department: form.department.trim() || null,
      club_or_group: form.club_or_group.trim() || null,
      notes: form.notes.trim() || null,
    });
    if (error) {
      toast("Could not save contact", "error", error.message);
      return;
    }
    toast("Contact added!", "success");
    setCreateOpen(false);
    setForm({ full_name: "", email: "", phone: "", relationship_category: "classmate", department: "CSE", club_or_group: "", notes: "" });
    void load();
  }

  async function toggleFavorite(c: ContactRow) {
    await supabase.from("contacts").update({ is_favorite: !c.is_favorite }).eq("id", c.id);
    void load();
  }

  async function deleteContact(c: ContactRow) {
    await supabase.from("contacts").delete().eq("id", c.id);
    setActiveContact(null);
    toast("Contact deleted", "info");
    void load();
  }

  async function addNote() {
    if (!user || !activeContact || !noteInput.trim()) return;
    await supabase.from("contact_notes").insert({ owner_id: user.id, contact_id: activeContact.id, body: noteInput.trim() });
    setNoteInput("");
    void openProfile(activeContact);
    toast("Note added", "success");
  }

  async function addFollowup() {
    if (!user || !activeContact || !followupInput.trim()) return;
    const due = new Date(Date.now() + 2 * 86400000).toISOString();
    await supabase.from("contact_followups").insert({
      owner_id: user.id,
      contact_id: activeContact.id,
      title: followupInput.trim(),
      due_at: due,
    });
    setFollowupInput("");
    void openProfile(activeContact);
    toast("Follow-up reminder set (in 2 days)", "success");
  }

  async function sendInAppMessage() {
    if (!user || !activeContact || !msgInput.trim()) return;
    await supabase.from("messages").insert({
      sender_id: user.id,
      contact_id: activeContact.id,
      body: msgInput.trim(),
    });
    setMsgInput("");
    toast("Message logged in history", "success");
  }

  const filtered = contacts.filter((c) => {
    if (favoritesOnly && !c.is_favorite) return false;
    if (category !== "all" && c.relationship_category !== category) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        c.full_name.toLowerCase().includes(q) ||
        (c.email || "").toLowerCase().includes(q) ||
        (c.club_or_group || "").toLowerCase().includes(q)
      );
    }
    return true;
  });

  return (
    <AppShell>
      <PageHeader
        eyebrow="Phase 2 · Student Relationship Records"
        title="Contacts"
        subtitle="Your personal directory of classmates, teammates, faculty, clubs & mentors — zero scraped private directories."
        actions={
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" /> Add Contact
          </Button>
        }
      />

      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3.5 top-3 h-4 w-4 text-[var(--text-muted)]" />
          <Input
            placeholder="Search name, email, or club..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-10"
          />
        </div>
        <Button
          size="sm"
          variant={favoritesOnly ? "accent" : "outline"}
          onClick={() => setFavoritesOnly((v) => !v)}
        >
          <Star className="h-3.5 w-3.5" /> Favorites
        </Button>
      </div>

      <div className="mb-5 flex flex-wrap gap-1.5">
        {CATEGORIES.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setCategory(cat)}
            className={`cursor-pointer rounded-full px-3 py-1 text-xs font-semibold capitalize transition-colors ${
              category === cat
                ? "bg-[var(--primary)] text-white dark:text-[#042f2e]"
                : "bg-[var(--surface-muted)] text-[var(--text-muted)] hover:text-[var(--text)]"
            }`}
          >
            {cat.replace("_", " ")}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Skeleton className="h-36" />
          <Skeleton className="h-36" />
          <Skeleton className="h-36" />
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<Users className="h-6 w-6" />}
          title="No matching contacts"
          description="Contacts are added when you create them or when someone books through your scheduling link."
          action={<Button onClick={() => setCreateOpen(true)}><Plus className="h-4 w-4" /> Add Contact</Button>}
        />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((c) => (
            <Card key={c.id} className="flex flex-col justify-between p-4 transition-all hover:border-[var(--primary)]/50">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <button type="button" onClick={() => void openProfile(c)} className="cursor-pointer text-left">
                    <h3 className="text-sm font-extrabold text-[var(--text)] hover:text-[var(--primary)]">
                      {c.full_name}
                    </h3>
                    <Badge tone="teal" className="mt-1">{c.relationship_category.replace("_", " ")}</Badge>
                  </button>
                  <button
                    type="button"
                    aria-label="Toggle favorite"
                    onClick={() => void toggleFavorite(c)}
                    className="cursor-pointer rounded-lg p-1.5 hover:bg-[var(--surface-muted)]"
                  >
                    <Star className={`h-4 w-4 ${c.is_favorite ? "fill-amber-400 text-amber-400" : "text-[var(--text-muted)]"}`} />
                  </button>
                </div>
                <div className="mt-3 space-y-1 text-xs text-[var(--text-muted)]">
                  {c.email && <p className="flex items-center gap-1.5 truncate"><Mail className="h-3 w-3 shrink-0" /> {c.email}</p>}
                  {c.department && <p className="flex items-center gap-1.5"><Building2 className="h-3 w-3 shrink-0" /> {c.department} {c.club_or_group ? `· ${c.club_or_group}` : ""}</p>}
                </div>
              </div>
              <div className="mt-4 flex items-center gap-1.5 border-t border-[var(--border)] pt-3">
                <Link href="/meetings" className="flex-1">
                  <Button size="sm" variant="secondary" className="w-full"><CalendarPlus className="h-3.5 w-3.5" /> Meet</Button>
                </Link>
                <Button size="sm" variant="outline" onClick={() => void openProfile(c)}>Profile</Button>
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label="Share booking link"
                  onClick={() => {
                    navigator.clipboard?.writeText(`${window.location.origin}/u/${profile?.handle || "me"}`);
                    toast("Booking link copied for " + c.full_name, "success");
                  }}
                >
                  <Share2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Add Student / Faculty Contact" description="Only store contact details voluntarily provided by you or authorized bookings.">
        <form onSubmit={createContact} className="space-y-3.5">
          <div>
            <label className="mb-1 block text-xs font-semibold">Full Name *</label>
            <Input required value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} placeholder="Dr. S. Kavitha / Kavin R" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold">Category</label>
              <select
                value={form.relationship_category}
                onChange={(e) => setForm({ ...form, relationship_category: e.target.value })}
                className="h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-sm"
              >
                {CATEGORIES.filter((x) => x !== "all").map((cat) => (
                  <option key={cat} value={cat}>{cat.replace("_", " ")}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Department</label>
              <Input value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold">Email (optional)</label>
              <Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Phone (optional)</label>
              <Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold">Club / Group</label>
            <Input value={form.club_or_group} onChange={(e) => setForm({ ...form, club_or_group: e.target.value })} placeholder="GitHub Community / SIH Team" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold">Notes</label>
            <Textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button type="submit">Save Contact</Button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(activeContact)} onClose={() => setActiveContact(null)} title={activeContact?.full_name || "Contact Profile"} maxWidth="max-w-xl">
        {activeContact && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-2 text-xs text-[var(--text-muted)]">
                <Badge tone="teal">{activeContact.relationship_category.replace("_", " ")}</Badge>
                {activeContact.email && <span className="flex items-center gap-1"><Mail className="h-3.5 w-3.5" /> {activeContact.email}</span>}
                {activeContact.phone && <span className="flex items-center gap-1"><Phone className="h-3.5 w-3.5" /> {activeContact.phone}</span>}
              </div>
              <Button size="sm" variant="ghost" onClick={() => void deleteContact(activeContact)}>
                <Trash2 className="h-3.5 w-3.5 text-[var(--danger)]" />
              </Button>
            </div>

            <div className="space-y-2 rounded-2xl bg-[var(--bg)] p-4">
              <p className="flex items-center gap-1.5 text-xs font-bold"><StickyNote className="h-3.5 w-3.5 text-[var(--primary)]" /> Notes</p>
              <div className="flex gap-2">
                <Input placeholder="Add meeting or project note..." value={noteInput} onChange={(e) => setNoteInput(e.target.value)} />
                <Button size="sm" onClick={() => void addNote()}>Add</Button>
              </div>
              {notesList.map((n) => (
                <div key={n.id} className="rounded-xl bg-[var(--surface)] px-3 py-2 text-xs">
                  <p>{n.body}</p>
                  <p className="mt-0.5 text-[10px] text-[var(--text-muted)]">{formatIstDateTime(n.created_at)}</p>
                </div>
              ))}
            </div>

            <div className="space-y-2 rounded-2xl bg-[var(--bg)] p-4">
              <p className="flex items-center gap-1.5 text-xs font-bold"><BellPlus className="h-3.5 w-3.5 text-[var(--accent)]" /> Follow-up Reminders</p>
              <div className="flex gap-2">
                <Input placeholder="e.g. Check lab record draft..." value={followupInput} onChange={(e) => setFollowupInput(e.target.value)} />
                <Button size="sm" variant="accent" onClick={() => void addFollowup()}>Remind</Button>
              </div>
              {followups.map((f) => (
                <div key={f.id} className="flex items-center justify-between rounded-xl bg-[var(--surface)] px-3 py-2 text-xs">
                  <span>{f.title}</span>
                  <Badge tone="amber">{f.status}</Badge>
                </div>
              ))}
            </div>

            <div className="space-y-2 rounded-2xl bg-[var(--bg)] p-4">
              <p className="flex items-center gap-1.5 text-xs font-bold"><MessageSquare className="h-3.5 w-3.5 text-[var(--primary)]" /> Quick In-App Message</p>
              <div className="flex gap-2">
                <Input placeholder="Send a quick note..." value={msgInput} onChange={(e) => setMsgInput(e.target.value)} />
                <Button size="sm" onClick={() => void sendInAppMessage()}>Send</Button>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </AppShell>
  );
}
