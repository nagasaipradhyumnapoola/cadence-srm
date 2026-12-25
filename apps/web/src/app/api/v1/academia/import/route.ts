import { NextResponse } from "next/server";
import { createRequestSupabase } from "@/lib/supabase/server";
import { applyAcademiaSnapshot, type AcademiaSnapshotPayload } from "@/lib/academia-import";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const supabase = await createRequestSupabase(req);
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }
  const body = (await req.json().catch(() => null)) as AcademiaSnapshotPayload | null;
  if (!body) {
    return NextResponse.json({ error: "Invalid snapshot payload" }, { status: 400 });
  }
  try {
    const result = await applyAcademiaSnapshot(supabase, auth.user.id, body);
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to import snapshot" },
      { status: 500 }
    );
  }
}
