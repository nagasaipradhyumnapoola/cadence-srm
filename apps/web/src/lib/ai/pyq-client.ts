/**
 * Live SRM PYQ API Connector
 * Docs: https://srm-pyq-api.vercel.app/
 * Base: https://srm-pyq-api.onrender.com
 */

export const PYQ_API_BASE = "https://srm-pyq-api.onrender.com";

export interface PyqCourse {
  id: string;
  course_code: string;
  course_name: string;
  department: string | null;
  program: string | null;
  semester: number | null;
  is_active: boolean;
}

export interface PyqPaper {
  id: string;
  course_code?: string;
  title?: string;
  exam_type?: string;
  year?: number | string;
  regulation?: string;
  semester?: string | number;
  files?: Array<{ id: string; filename?: string; mime_type?: string }>;
}

export function normalizeCourseCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export async function checkPyqHealth(): Promise<{ ok: boolean }> {
  try {
    const res = await fetch(`${PYQ_API_BASE}/health`, {
      signal: AbortSignal.timeout(8000),
      next: { revalidate: 300 },
    });
    if (!res.ok) return { ok: false };
    const data = (await res.json()) as { ok?: boolean };
    return { ok: Boolean(data.ok) };
  } catch {
    return { ok: false };
  }
}

export async function fetchPyqCourses(params: {
  query?: string;
  limit?: number;
  cursor?: string;
}): Promise<{ data: PyqCourse[]; hasMore: boolean; nextCursor: string | null; error?: string }> {
  const limit = Math.min(Math.max(params.limit ?? 30, 1), 100);
  const url = new URL(`${PYQ_API_BASE}/v1/courses`);
  url.searchParams.set("limit", String(limit));
  if (params.cursor) url.searchParams.set("cursor", params.cursor);

  try {
    const res = await fetch(url.toString(), {
      signal: AbortSignal.timeout(12000),
      next: { revalidate: 600 },
    });
    if (!res.ok) return { data: [], hasMore: false, nextCursor: null, error: `PYQ API HTTP ${res.status}` };
    const json = (await res.json()) as {
      data?: PyqCourse[];
      page?: { has_more?: boolean; next_cursor?: string | null };
    };
    let rows = (json.data ?? []).map((c) => ({
      ...c,
      course_code: c.course_code.replace(/^[\s,.\]]+/, "").trim(),
    }));
    if (params.query?.trim()) {
      const q = params.query.trim().toLowerCase();
      const qNorm = normalizeCourseCode(params.query);
      rows = rows.filter(
        (c) =>
          c.course_name.toLowerCase().includes(q) ||
          normalizeCourseCode(c.course_code).includes(qNorm)
      );
    }
    return {
      data: rows,
      hasMore: Boolean(json.page?.has_more),
      nextCursor: json.page?.next_cursor ?? null,
    };
  } catch (err) {
    return {
      data: [],
      hasMore: false,
      nextCursor: null,
      error: err instanceof Error ? err.message : "PYQ API unreachable",
    };
  }
}

export async function fetchCoursePapers(courseCode: string): Promise<{
  course: PyqCourse | null;
  papers: PyqPaper[];
  error?: string;
}> {
  const clean = encodeURIComponent(courseCode.trim().toUpperCase());
  try {
    const [courseRes, papersRes] = await Promise.all([
      fetch(`${PYQ_API_BASE}/v1/courses/${clean}`, { signal: AbortSignal.timeout(12000), next: { revalidate: 600 } }),
      fetch(`${PYQ_API_BASE}/v1/courses/${clean}/papers`, { signal: AbortSignal.timeout(12000), next: { revalidate: 600 } }),
    ]);

    const course = courseRes.ok ? ((await courseRes.json()) as { data?: PyqCourse }).data ?? null : null;
    const papersJson = papersRes.ok ? ((await papersRes.json()) as { data?: PyqPaper[] }) : { data: [] };
    return { course, papers: papersJson.data ?? [] };
  } catch (err) {
    return {
      course: null,
      papers: [],
      error: err instanceof Error ? err.message : "PYQ course lookup failed",
    };
  }
}

/**
 * Deterministic frequency analysis across retrieved paper metadata.
 * Note: explicitly framed as historical coverage, never a guarantee of future exam questions.
 */
export function analyzePaperCoverage(papers: PyqPaper[]) {
  const byExamType: Record<string, number> = {};
  const byYear: Record<string, number> = {};
  const keywords: Record<string, { count: number; years: Set<string> }> = {};

  const stop = new Set(["paper", "exam", "semester", "question", "srm", "end", "mid", "term", "regulation", "btech", "pdf", "and", "the", "for", "with"]);

  for (const p of papers) {
    const et = String(p.exam_type || "Unspecified").toUpperCase();
    byExamType[et] = (byExamType[et] ?? 0) + 1;
    const yr = String(p.year || "Unknown");
    byYear[yr] = (byYear[yr] ?? 0) + 1;

    const text = `${p.title ?? ""} ${p.exam_type ?? ""} ${p.regulation ?? ""}`.toLowerCase();
    for (const tok of text.split(/[^a-z0-9]+/)) {
      if (tok.length < 3 || stop.has(tok) || /^\d+$/.test(tok)) continue;
      if (!keywords[tok]) keywords[tok] = { count: 0, years: new Set() };
      keywords[tok].count += 1;
      keywords[tok].years.add(yr);
    }
  }

  const topics = Object.entries(keywords)
    .map(([topic, info]) => ({
      topic,
      appearance_count: info.count,
      total_papers: papers.length,
      years: Array.from(info.years),
      priority_score: Number((info.count / Math.max(1, papers.length)).toFixed(2)),
    }))
    .sort((a, b) => b.appearance_count - a.appearance_count)
    .slice(0, 12);

  return {
    totalPapers: papers.length,
    byExamType,
    byYear,
    topics,
    disclaimer: "Historical paper coverage only — not a guarantee of future exam questions.",
  };
}
