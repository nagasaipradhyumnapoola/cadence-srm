import { NextResponse } from "next/server";
import { PublicBookingSchema } from "@cadence/shared";
import { sendBookingMail } from "@/lib/email";
import { createRequestSupabase } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const raw = await req.json().catch(() => null);
  const parsed = PublicBookingSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid booking request", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  // Signed-in students keep the booking in their own account; everyone else books as a guest.
  const supabase = await createRequestSupabase(req);
  const { data, error } = await supabase.rpc("book_public_meeting", {
    p_handle: parsed.data.handle,
    p_slug: parsed.data.slug,
    p_starts_at: parsed.data.starts_at,
    p_guest_name: parsed.data.guest_name,
    p_guest_email: parsed.data.guest_email || "",
    p_answers: parsed.data.answers,
    p_token: parsed.data.token || null,
    p_notes: parsed.data.notes || "",
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  if (!data || data.error) {
    return NextResponse.json({ error: data?.error?.replace(" \u2014 ", ". ") || "Unable to book slot" }, { status: 409 });
  }
  const emailed = Boolean(data.guest_mail) && await sendBookingMail({
    plain: data.guest_mail !== "full",
    to: parsed.data.guest_email || "",
    kind: data.status === "pending" ? "requested" : "booked",
    title: data.title,
    hostName: data.host_name,
    startsAt: data.starts_at,
    endsAt: data.ends_at,
    location: data.location,
    manageUrl: data.manage_token ? `${new URL(req.url).origin}/m/${data.manage_token}` : null,
  });
  // How we may email the guest is our own business.
  const { guest_mail: _mail, ...booking } = data;
  return NextResponse.json({ ...booking, emailed }, { status: 201 });
}
