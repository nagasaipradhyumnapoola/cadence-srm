"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Plus, Star, Trash2, Users } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { useApp } from "@/components/providers";
import { createClient } from "@/lib/supabase/client";
import { Badge, Button, Card, Chips, EmptyState, Input, Modal, PageHeader, Select, Skeleton, Textarea } from "@/components/ui";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { hue } from "@/lib/hue";
import { cn, formatIstDateTime } from "@/lib/utils";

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

/** "club_member" becomes "Club member". */
const nameOf = (category: string) => category.charAt(0).toUpperCase() + category.slice(1).replaceAll("_", " ");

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
    const { error } = await supabase.from("contacts").update({ is_favorite: !c.is_favorite }).eq("id", c.id);
    if (error) toast("Not saved", "error", error.message);
    void load();
  }

  async function deleteContact(c: ContactRow) {
    const { error } = await supabase.from("contacts").delete().eq("id", c.id);
    if (error) toast("Not deleted", "error", error.message);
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
        title="Contacts"
        subtitle="People you study and meet with."
        actions={
          <Button onClick={() => setCreateOpen(true)}>
            <Plus /> Add contact
          </Button>
        }
      />

      {contacts.length > 0 && (
        <div className="mb-7 flex flex-col gap-3">
          <Input type="search" aria-label="Search contacts" placeholder="Search by name, email or club" value={search} onChange={(e) => setSearch(e.target.value)} className="max-w-md" />
          <Chips
            label="Which contacts"
            value={favoritesOnly ? "favorites" : category}
            onChange={(next) => {
              setFavoritesOnly(next === "favorites");
              setCategory(next === "favorites" ? "all" : next);
            }}
            options={[
              { value: "all", label: "All" },
              { value: "favorites", label: "Favourites" },
              ...CATEGORIES.filter((c) => c !== "all").map((c) => ({ value: c, label: nameOf(c) })),
            ]}
          />
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Skeleton className="h-36" />
          <Skeleton className="h-36" />
          <Skeleton className="h-36" />
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<Users className="size-6" />}
          title={contacts.length ? "No one matches" : "No contacts yet"}
          description={contacts.length ? "Try a shorter name, or another group." : "Add a classmate, or let people book a time with you. They are added here."}
          action={contacts.length ? undefined : <Button onClick={() => setCreateOpen(true)}><Plus /> Add contact</Button>}
        />
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((c) => (
            <Card key={c.id} style={hue(c.full_name)} className="flex flex-col justify-between gap-5">
              <div className="flex items-start gap-3.5">
                <Avatar className="size-12">
                  <AvatarFallback className="bg-hue text-lg text-(--ink-on-hue)">{c.full_name.trim().charAt(0).toUpperCase()}</AvatarFallback>
                </Avatar>
                <div className="min-w-0 flex-1">
                  <h2 className="text-xl break-words">{c.full_name}</h2>
                  <p className="mt-0.5 truncate text-sm text-muted-foreground">{[nameOf(c.relationship_category), c.club_or_group || c.department].filter(Boolean).join(", ")}</p>
                  {c.email && <p className="truncate text-sm text-muted-foreground">{c.email}</p>}
                </div>
                <Button variant="ghost" size="icon" className="-mt-1.5 -mr-2" aria-pressed={c.is_favorite} aria-label={`Favourite: ${c.full_name}`} onClick={() => void toggleFavorite(c)}>
                  <Star className={cn(c.is_favorite && "fill-current text-(--warning)")} />
                </Button>
              </div>
              <div className="flex gap-2">
                <Button variant="secondary" className="flex-1" onClick={() => void openProfile(c)}>
                  Open
                </Button>
                <Button
                  variant="outline"
                  className="flex-1"
                  onClick={() => {
                    void navigator.clipboard?.writeText(`${window.location.origin}/u/${profile?.handle || "me"}`);
                    toast("Your booking link is copied", "success", `Send it to ${c.full_name}.`);
                  }}
                >
                  Copy my link
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Add a contact" description="Only you can see your contacts.">
        <form onSubmit={createContact} className="flex flex-col gap-3.5">
          <div>
            <label className="mb-2 block text-sm text-muted-foreground">Name</label>
            <Input required value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} placeholder="Asha Nair" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-2 block text-sm text-muted-foreground">Group</label>
              <Select
                value={form.relationship_category}
                onChange={(e) => setForm({ ...form, relationship_category: e.target.value })}
                
              >
                {CATEGORIES.filter((x) => x !== "all").map((cat) => (
                  <option key={cat} value={cat}>{nameOf(cat)}</option>
                ))}
              </Select>
            </div>
            <div>
              <label className="mb-2 block text-sm text-muted-foreground">Department</label>
              <Input value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-2 block text-sm text-muted-foreground">Email</label>
              <Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </div>
            <div>
              <label className="mb-2 block text-sm text-muted-foreground">Phone</label>
              <Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            </div>
          </div>
          <div>
            <label className="mb-2 block text-sm text-muted-foreground">Club or team</label>
            <Input value={form.club_or_group} onChange={(e) => setForm({ ...form, club_or_group: e.target.value })} placeholder="Robotics club" />
          </div>
          <div>
            <label className="mb-2 block text-sm text-muted-foreground">Notes</label>
            <Textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button type="submit">Save</Button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(activeContact)} onClose={() => setActiveContact(null)} title={activeContact?.full_name || "Contact"}>
        {activeContact && (
          <div className="flex flex-col gap-5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 text-muted-foreground">
                <p>{nameOf(activeContact.relationship_category)}</p>
                {activeContact.email && <p className="break-all">{activeContact.email}</p>}
                {activeContact.phone && <p>{activeContact.phone}</p>}
              </div>
              <Button variant="ghost" size="icon" aria-label={`Delete ${activeContact.full_name}`} onClick={() => void deleteContact(activeContact)}>
                <Trash2 className="text-destructive" />
              </Button>
            </div>

            <div className="flex flex-col gap-3 border-t border-border pt-5">
              <h3 className="text-lg">Notes</h3>
              <div className="flex gap-2">
                <Input aria-label="New note" placeholder="Something to remember" value={noteInput} onChange={(e) => setNoteInput(e.target.value)} />
                <Button onClick={() => void addNote()}>Add</Button>
              </div>
              {notesList.map((n) => (
                <div key={n.id} className="rounded-xl bg-muted px-4 py-3 text-sm">
                  <p>{n.body}</p>
                  <p className="mt-1 text-sm text-muted-foreground">{formatIstDateTime(n.created_at)}</p>
                </div>
              ))}
            </div>

            <div className="flex flex-col gap-3 border-t border-border pt-5">
              <h3 className="text-lg">Reminders</h3>
              <div className="flex gap-2">
                <Input aria-label="New reminder" placeholder="Send the lab record" value={followupInput} onChange={(e) => setFollowupInput(e.target.value)} />
                <Button onClick={() => void addFollowup()}>Remind</Button>
              </div>
              {followups.map((f) => (
                <div key={f.id} className="flex items-center justify-between rounded-xl bg-muted px-4 py-3 text-sm">
                  <span>{f.title}</span>
                  <Badge variant="warning">{f.status}</Badge>
                </div>
              ))}
            </div>

            <div className="flex flex-col gap-3 border-t border-border pt-5">
              <h3 className="text-lg">Message</h3>
              <div className="flex gap-2">
                <Input aria-label="Message" placeholder="Write a message" value={msgInput} onChange={(e) => setMsgInput(e.target.value)} />
                <Button onClick={() => void sendInAppMessage()}>Send</Button>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </AppShell>
  );
}
