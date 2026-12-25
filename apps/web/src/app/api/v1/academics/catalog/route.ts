import { NextResponse } from "next/server";
import catalog from "@/data/srm_public_verified.json";
import { createAnonSupabase } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const section = url.searchParams.get("section") || "summary";
  const q = (url.searchParams.get("q") || "").trim().toLowerCase();
  const specialization = (url.searchParams.get("specialization") || "").trim().toLowerCase();
  const semester = url.searchParams.get("semester");

  const data = catalog as unknown as {
    exported_at: string;
    scope: string;
    counts: Record<string, number>;
    programs: Array<{ title?: string | null; faculty?: string | null; source_url?: string | null }>;
    minor_options: Array<{ title?: string | null; department_as_printed?: string | null; source_url?: string | null }>;
    departments: Array<{ faculty?: string | null; department?: string | null; evidence?: string | null; faculty_profile_links?: string | null; missing?: string | null; department_url?: string | null }>;
    curriculum_2026: Array<{ specialization?: string | null; semester?: number | null; title?: string | null; credits?: number | null; entry_type?: string | null; source_url?: string | null }>;
    archived_documents: Array<{ title?: string | null; url?: string | null; sha256?: string | null; category?: string | null }>;
    coverage_gaps: Array<{ id: string; priority: number; status: string; checked_at: string }>;
    faculty_directory_stats: { total_records: number; distinct_urls: number };
  };

  if (section === "curriculum") {
    let rows = data.curriculum_2026;
    if (specialization) {
      rows = rows.filter((r) => (r.specialization || "").toLowerCase().includes(specialization));
    }
    if (semester && semester !== "all") {
      rows = rows.filter((r) => String(r.semester) === semester);
    }
    if (q) {
      rows = rows.filter(
        (r) =>
          (r.title || "").toLowerCase().includes(q) ||
          (r.specialization || "").toLowerCase().includes(q)
      );
    }
    const specializations = Array.from(
      new Set(data.curriculum_2026.map((r) => r.specialization).filter(Boolean))
    ).sort();
    return NextResponse.json({ total: rows.length, specializations, rows: rows.slice(0, 120) });
  }

  if (section === "programs") {
    const rows = q ? data.programs.filter((p) => (p.title || "").toLowerCase().includes(q)) : data.programs;
    return NextResponse.json({ total: rows.length, rows: rows.slice(0, 150) });
  }

  if (section === "departments") {
    const rows = q
      ? data.departments.filter(
          (d) =>
            (d.department || "").toLowerCase().includes(q) ||
            (d.faculty || "").toLowerCase().includes(q)
        )
      : data.departments;
    return NextResponse.json({ total: rows.length, rows });
  }

  if (section === "minors") {
    return NextResponse.json({ total: data.minor_options.length, rows: data.minor_options });
  }

  if (section === "documents") {
    const rows = q
      ? data.archived_documents.filter((d) => (d.title || "").toLowerCase().includes(q))
      : data.archived_documents;
    return NextResponse.json({ total: rows.length, rows: rows.slice(0, 120) });
  }

  const supabase = createAnonSupabase();
  const [roomsRes, diffsRes] = await Promise.all([
    supabase.from("campus_rooms").select("room_code,building,capacity,notes").limit(q ? 40 : 12),
    supabase.from("calendar_reconciliation_diffs").select("*").order("date"),
  ]);

  return NextResponse.json({
    exported_at: data.exported_at,
    scope: data.scope,
    counts: data.counts,
    faculty_directory_stats: data.faculty_directory_stats,
    coverage_gaps: data.coverage_gaps,
    reconciliation_diffs: diffsRes.data ?? [],
    sample_rooms: roomsRes.data ?? [],
  });
}
