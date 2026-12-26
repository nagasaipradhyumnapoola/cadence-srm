import { NextResponse } from "next/server";
import { createAnonSupabase } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/** The phone and Windows apps ask here for new notices. Their key travels in a header, so it stays out of logs. */
export async function GET(req: Request) {
  const key = req.headers.get("x-device-key") ?? "";
  if (!/^[0-9a-f]{64}$/.test(key)) return NextResponse.json({ known: false, items: [] });
  const { data, error } = await createAnonSupabase().rpc("device_notices", { p_key: key });
  // Never "unknown" on a failure: that would make the app forget its key.
  if (error || !data) return NextResponse.json({ error: "Try again later" }, { status: 503 });
  return NextResponse.json(data, { headers: { "Cache-Control": "no-store" } });
}
