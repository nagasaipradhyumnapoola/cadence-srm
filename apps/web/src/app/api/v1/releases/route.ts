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

  const repo = process.env.DOWNLOADS_RELEASE_REPO || "nagasaipradhyumnapoola/cadence-srm-releases";
  return NextResponse.json({
    releases: newestReleases(data ?? []),
    releases_repo_url: `https://github.com/${repo}/releases`,
  });
}
