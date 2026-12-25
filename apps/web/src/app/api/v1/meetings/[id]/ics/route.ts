import { NextResponse } from "next/server";
import { createRequestSupabase } from "@/lib/supabase/server";
import { generateIcsEvent } from "@/lib/ics";

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const supabase = await createRequestSupabase(req);
  const { data: mtg, error } = await supabase
    .from("meetings")
    .select("id,title,description,location,starts_at,ends_at")
    .eq("id", id)
    .maybeSingle();

  if (error || !mtg) {
    return NextResponse.json({ error: "Meeting not found" }, { status: 404 });
  }

  const ics = generateIcsEvent({
    uid: mtg.id,
    title: mtg.title,
    description: mtg.description || "",
    location: mtg.location || "SRM KTR",
    startsAt: mtg.starts_at,
    endsAt: mtg.ends_at,
  });

  return new NextResponse(ics, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename="cadence-${mtg.id.slice(0, 8)}.ics"`,
    },
  });
}
