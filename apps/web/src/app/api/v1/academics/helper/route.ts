import { NextResponse } from "next/server";
import helperRaw from "@/data/srm_helper_catalog.json";

export const dynamic = "force-dynamic";

export interface HelperResourceItem {
  label: string;
  url: string;
  embedUrl: string | null;
  kind: string;
}

export interface HelperSubject {
  name: string;
  semester: number;
  pyqs: HelperResourceItem[];
  notes: HelperResourceItem[];
  strategies: string[];
  tip: string | null;
}

interface HelperCatalog {
  source: string;
  attribution: string;
  extracted_at: string;
  totals: { semesters: number; subjects: number; pyqs: number; notes: number; strategies: number };
  semesters: Array<{ semester: number; subjects: HelperSubject[] }>;
}

const catalog = helperRaw as unknown as HelperCatalog;

export async function GET(req: Request) {
  const url = new URL(req.url);
  const semParam = url.searchParams.get("semester");
  const q = (url.searchParams.get("q") || "").trim().toLowerCase();

  let semesters = catalog.semesters;
  if (semParam && semParam !== "all") {
    const semNum = Number(semParam);
    semesters = semesters.filter((s) => s.semester === semNum);
  }

  if (q) {
    semesters = semesters
      .map((s) => ({
        semester: s.semester,
        subjects: s.subjects.filter(
          (sub) =>
            sub.name.toLowerCase().includes(q) ||
            sub.pyqs.some((p) => p.label.toLowerCase().includes(q)) ||
            sub.notes.some((n) => n.label.toLowerCase().includes(q)) ||
            sub.strategies.some((st) => st.toLowerCase().includes(q))
        ),
      }))
      .filter((s) => s.subjects.length > 0);
  }

  return NextResponse.json({
    source: catalog.source,
    attribution: catalog.attribution,
    extracted_at: catalog.extracted_at,
    totals: catalog.totals,
    semesters,
  });
}
