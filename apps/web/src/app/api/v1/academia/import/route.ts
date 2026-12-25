import { NextResponse } from "next/server";
import { createRequestSupabase } from "@/lib/supabase/server";
import { applyAcademiaSnapshot, SnapshotSchema } from "@/lib/academia-import";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const supabase = await createRequestSupabase(req);
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }
  const parsed = SnapshotSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return NextResponse.json(
      { error: `This does not look like a Cadence export (${issue?.path.join(".") || "file"}: ${issue?.message ?? "invalid"}).` },
      { status: 400 }
    );
  }
  const body = parsed.data;
  if (!body.enrollments?.length && !body.records?.length && !body.profile) {
    return NextResponse.json({ error: "Nothing to import: no courses, marks, exams, or profile found." }, { status: 400 });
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
