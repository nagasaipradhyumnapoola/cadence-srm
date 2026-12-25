import { NextResponse } from "next/server";
import { PublicBookingSchema } from "@cadence/shared";
import { createAnonSupabase } from "@/lib/supabase/server";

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

  const supabase = createAnonSupabase();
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
    return NextResponse.json({ error: data?.error || "Unable to book slot" }, { status: 409 });
  }
  return NextResponse.json(data, { status: 201 });
}
