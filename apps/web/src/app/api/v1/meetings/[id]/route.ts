import { NextResponse } from "next/server";
import { z } from "zod";
import { emailIsOn, sendBookingMail, type BookingMail } from "@/lib/email";
import { createRequestSupabase } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const Change = z.discriminatedUnion("action", [
  z.object({ action: z.literal("confirm") }),
  z.object({ action: z.literal("decline"), reason: z.string().max(500).optional() }),
  z.object({ action: z.literal("cancel"), reason: z.string().max(500).optional() }),
  z.object({ action: z.literal("move"), starts_at: z.string().datetime({ offset: true }) }),
  z.object({ action: z.literal("no_show"), value: z.boolean() }),
]);

/** The host answers, moves or cancels a meeting. The guest gets an email when a sender is set up. */
export async function PATCH(req: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const parsed = Change.safeParse(await req.json().catch(() => null));
  if (!parsed.success || !z.string().uuid().safeParse(id).success) return NextResponse.json({ error: "Bad request" }, { status: 400 });
  const change = parsed.data;

  const supabase = await createRequestSupabase(req);
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: "Sign in first" }, { status: 401 });

  const { data: before } = await supabase.from("meetings").select("*").eq("id", id).eq("host_id", auth.user.id).maybeSingle();
  if (!before) return NextResponse.json({ error: "Meeting not found" }, { status: 404 });

  const open = before.status === "pending" || before.status === "confirmed";
  if (change.action !== "no_show" && !open) return NextResponse.json({ error: "This meeting is already closed." }, { status: 409 });

  let update: Record<string, unknown>;
  if (change.action === "confirm") update = { status: "confirmed" };
  else if (change.action === "no_show") update = { no_show: change.value };
  else if (change.action === "move") {
    const start = Date.parse(change.starts_at);
    if (start < Date.now()) return NextResponse.json({ error: "Pick a time that has not passed." }, { status: 400 });
    update = { starts_at: new Date(start).toISOString(), ends_at: new Date(start + Date.parse(before.ends_at) - Date.parse(before.starts_at)).toISOString() };
  } else {
    update = { status: change.action === "cancel" ? "cancelled" : "declined", cancellation_reason: change.reason?.trim() || null };
    if ("cancelled_by" in before) update.cancelled_by = "host";
  }

  const { data: after, error } = await supabase.from("meetings").update(update).eq("id", id).select("*").single();
  if (error) {
    return error.code === "23P01"
      ? NextResponse.json({ error: "You already have a booking at that time." }, { status: 409 })
      : NextResponse.json({ error: error.message }, { status: 500 });
  }

  let emailed = false;
  const mayMail = emailIsOn() && change.action !== "no_show" && after.guest_email && Date.parse(before.starts_at) > Date.now();
  // Only guests who booked themselves get emails, a few per meeting. The database decides and counts.
  const { data: how } = mayMail ? await supabase.rpc("take_guest_mail", { p_meeting: id }) : { data: null };
  if (change.action !== "no_show" && how) {
    const { data: host } = await supabase.from("profiles").select("full_name").eq("id", auth.user.id).maybeSingle();
    const kind: BookingMail["kind"] = ({ confirm: "confirmed", decline: "declined", cancel: "cancelled", move: "moved" } as const)[change.action];
    emailed = await sendBookingMail({
      to: after.guest_email,
      plain: how !== "full",
      kind,
      title: String(after.title).split(" · ")[0],
      hostName: host?.full_name || "your host",
      startsAt: after.starts_at,
      endsAt: after.ends_at,
      location: after.location,
      reason: after.cancellation_reason,
      manageUrl: after.manage_token ? `${new URL(req.url).origin}/m/${after.manage_token}` : null,
    });
  }
  return NextResponse.json({ ok: true, emailed });
}
