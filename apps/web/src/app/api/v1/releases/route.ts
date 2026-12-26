import { NextResponse } from "next/server";
import { newestReleases } from "@/lib/releases";
import { createAnonSupabase } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function GET() {
  const supabase = createAnonSupabase();
  const { data } = await supabase
    .from("app_releases")
    .select("*")
    .eq("is_latest", true)
    .order("published_at", { ascending: false });

  return NextResponse.json({ releases: newestReleases(data ?? []) });
}
