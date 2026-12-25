/**
 * Live SRM PYQ API & Indexed Catalog Connector
 * Docs: https://srm-pyq-api.vercel.app/
 * Base: https://srm-pyq-api.onrender.com
 * Full local course index: 5,745 courses exported from /v1/courses
 */
import pyqIndexRaw from "@/data/srm_pyq_courses.json";

export const PYQ_API_BASE = "https://srm-pyq-api.onrender.com";

export interface PyqCourse {
  id: string;
  course_code: string;
  raw_code?: string;
  course_name: string;
  department: string | null;
  program?: string | null;
  semester: number | null;
  is_active?: boolean;
}

export interface PyqFile {
  id: string;
  paper_id?: string;
  filename?: string;
  object_key?: string;
  mime_type?: string;
  size_bytes?: number;
  public_url?: string;
  proxy_url: string;
  download_url: string;
}

export interface PyqPaper {
  id: string;
  course_id?: string;
  course_code?: string;
  title?: string;
  exam_type?: string;
  exam_year?: number | string | null;
  exam_month?: number | string | null;
  exam_term?: string | null;
  session_label?: string | null;
  year?: number | string;
  regulation?: string;
  semester?: string | number;
  files?: PyqFile[];
}

export function cleanCourseCode(raw: string): string {
  return raw
    .replace(/^[\s,.\]:;'"`]+/, "")
    .replace(/\s+/g, " ")
    .trim()
    .toUpperCase();
}

export function normalizeCourseCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

// Pre-build normalized in-memory index of all 5,745 SRM PYQ courses once per server worker
const INDEXED_COURSES: Array<PyqCourse & { norm: string; nameLower: string }> = (
  pyqIndexRaw as Array<{
    id: string;
    course_code: string;
    course_name: string;
    department: string | null;
    semester: number | null;
  }>
).map((c) => {
  const cleaned = cleanCourseCode(c.course_code);
  return {
    id: c.id,
    course_code: cleaned,
    raw_code: c.course_code,
    course_name: c.course_name,
    department: c.department ?? null,
    semester: c.semester ?? null,
    is_active: true,
    norm: normalizeCourseCode(c.course_code),
    nameLower: (c.course_name || "").toLowerCase(),
  };
});

export function getTotalIndexedCourses(): number {
  return INDEXED_COURSES.length;
}

export async function checkPyqHealth(): Promise<{ ok: boolean; indexed_courses: number }> {
  try {
    const res = await fetch(`${PYQ_API_BASE}/health`, {
      signal: AbortSignal.timeout(8000),
      next: { revalidate: 300 },
    });
    if (!res.ok) return { ok: false, indexed_courses: INDEXED_COURSES.length };
    const data = (await res.json()) as { ok?: boolean };
    return { ok: Boolean(data.ok), indexed_courses: INDEXED_COURSES.length };
  } catch {
    return { ok: false, indexed_courses: INDEXED_COURSES.length };
  }
}

export function searchIndexedPyqCourses(params: {
  query?: string;
  limit?: number;
  offset?: number;
}): { data: PyqCourse[]; totalMatching: number; totalIndexed: number; hasMore: boolean } {
  const limit = Math.min(Math.max(params.limit ?? 40, 1), 200);
  const offset = Math.max(params.offset ?? 0, 0);
  const q = (params.query ?? "").trim().toLowerCase();
  const qNorm = normalizeCourseCode(params.query ?? "");
  const tokens = q.split(/\s+/).filter(Boolean);

  let matches = INDEXED_COURSES;
  if (q) {
    matches = INDEXED_COURSES.filter((c) => {
      if (qNorm && c.norm.includes(qNorm)) return true;
      if (c.nameLower.includes(q)) return true;
      return tokens.length > 1 && tokens.every((t) => c.nameLower.includes(t) || c.norm.includes(normalizeCourseCode(t)));
    });
    // Sort exact code prefix matches first
    matches = [...matches].sort((a, b) => {
      const aStarts = qNorm && a.norm.startsWith(qNorm) ? 0 : 1;
      const bStarts = qNorm && b.norm.startsWith(qNorm) ? 0 : 1;
      if (aStarts !== bStarts) return aStarts - bStarts;
      return a.course_code.localeCompare(b.course_code);
    });
  }

  const slice = matches.slice(offset, offset + limit).map(({ norm: _n, nameLower: _nl, ...rest }) => rest);
  return {
    data: slice,
    totalMatching: matches.length,
    totalIndexed: INDEXED_COURSES.length,
    hasMore: offset + limit < matches.length,
  };
}

export async function fetchPyqCourses(params: {
  query?: string;
  limit?: number;
  cursor?: string;
  live?: boolean;
}): Promise<{
  data: PyqCourse[];
  totalIndexed: number;
  totalMatching: number;
  hasMore: boolean;
  nextCursor: string | null;
  error?: string;
}> {
  if (!params.live && !params.cursor) {
    const res = searchIndexedPyqCourses({ query: params.query, limit: params.limit });
    return {
      ...res,
      nextCursor: null,
    };
  }

  const limit = Math.min(Math.max(params.limit ?? 30, 1), 100);
  const url = new URL(`${PYQ_API_BASE}/v1/courses`);
  url.searchParams.set("limit", String(limit));
  if (params.cursor) url.searchParams.set("cursor", params.cursor);

  try {
    const res = await fetch(url.toString(), {
      signal: AbortSignal.timeout(12000),
      next: { revalidate: 600 },
    });
    if (!res.ok) {
      const fallback = searchIndexedPyqCourses({ query: params.query, limit });
      return { ...fallback, nextCursor: null, error: `Live PYQ API HTTP ${res.status} — showing full local index.` };
    }
    const json = (await res.json()) as {
      data?: PyqCourse[];
      page?: { has_more?: boolean; next_cursor?: string | null };
    };
    let rows = (json.data ?? []).map((c) => ({
      ...c,
      raw_code: c.course_code,
      course_code: cleanCourseCode(c.course_code),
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
      totalIndexed: INDEXED_COURSES.length,
      totalMatching: rows.length,
      hasMore: Boolean(json.page?.has_more),
      nextCursor: json.page?.next_cursor ?? null,
    };
  } catch (err) {
    const fallback = searchIndexedPyqCourses({ query: params.query, limit });
    return {
      ...fallback,
      nextCursor: null,
      error: err instanceof Error ? err.message : "PYQ API unreachable",
    };
  }
}

export async function fetchPaperFiles(paperId: string): Promise<PyqFile[]> {
  try {
    const res = await fetch(`${PYQ_API_BASE}/v1/papers/${encodeURIComponent(paperId)}/files`, {
      signal: AbortSignal.timeout(10000),
      next: { revalidate: 600 },
    });
    if (!res.ok) return [];
    const json = (await res.json()) as {
      data?: Array<{
        id: string;
        paper_id?: string;
        object_key?: string;
        filename?: string;
        mime_type?: string;
        size_bytes?: number;
        public_url?: string;
      }>;
    };
    return (json.data ?? []).map((f) => {
      const nameFromKey = f.object_key ? f.object_key.split("/").pop() : undefined;
      return {
        id: f.id,
        paper_id: f.paper_id ?? paperId,
        filename: f.filename || nameFromKey || `${f.id}.pdf`,
        object_key: f.object_key,
        mime_type: f.mime_type || "application/pdf",
        size_bytes: f.size_bytes,
        public_url: f.public_url,
        proxy_url: `/api/v1/academics/pyq/file/${encodeURIComponent(f.id)}`,
        download_url: `/api/v1/academics/pyq/file/${encodeURIComponent(f.id)}?download=1`,
      };
    });
  } catch {
    return [];
  }
}

export async function fetchCoursePapers(courseCodeOrRaw: string): Promise<{
  course: PyqCourse | null;
  papers: PyqPaper[];
  error?: string;
}> {
  const norm = normalizeCourseCode(courseCodeOrRaw);
  const indexedMatch =
    INDEXED_COURSES.find((c) => c.norm === norm) ??
    INDEXED_COURSES.find((c) => c.raw_code === courseCodeOrRaw);

  const apiCode = indexedMatch?.raw_code ?? courseCodeOrRaw.trim().toUpperCase();
  const clean = encodeURIComponent(apiCode);

  try {
    const [courseRes, papersRes] = await Promise.all([
      fetch(`${PYQ_API_BASE}/v1/courses/${clean}`, { signal: AbortSignal.timeout(12000), next: { revalidate: 600 } }),
      fetch(`${PYQ_API_BASE}/v1/courses/${clean}/papers`, { signal: AbortSignal.timeout(12000), next: { revalidate: 600 } }),
    ]);

    const rawCourse = courseRes.ok ? ((await courseRes.json()) as { data?: PyqCourse }).data ?? null : null;
    const course = rawCourse
      ? { ...rawCourse, course_code: cleanCourseCode(rawCourse.course_code) }
      : indexedMatch
        ? {
            id: indexedMatch.id,
            course_code: indexedMatch.course_code,
            course_name: indexedMatch.course_name,
            department: indexedMatch.department,
            semester: indexedMatch.semester,
          }
        : null;

    const papersJson = papersRes.ok ? ((await papersRes.json()) as { data?: PyqPaper[] }) : { data: [] };
    const basePapers = papersJson.data ?? [];

    // Hydrate attached PDF files in parallel (capped to 20 papers for fast response)
    const hydrated = await Promise.all(
      basePapers.map(async (p, idx) => {
        const year = p.year ?? p.exam_year ?? (p.session_label?.match(/20\d{2}/)?.[0] ?? undefined);
        const examType = p.exam_type ?? p.session_label ?? p.exam_term ?? "Semester";
        if (idx >= 20) return { ...p, year, exam_type: examType, files: [] };
        const files = await fetchPaperFiles(p.id);
        return { ...p, year, exam_type: examType, files };
      })
    );

    return { course, papers: hydrated };
  } catch (err) {
    return {
      course: indexedMatch
        ? {
            id: indexedMatch.id,
            course_code: indexedMatch.course_code,
            course_name: indexedMatch.course_name,
            department: indexedMatch.department,
            semester: indexedMatch.semester,
          }
        : null,
      papers: [],
      error: err instanceof Error ? err.message : "PYQ course lookup failed",
    };
  }
}

/**
 * Deterministic frequency analysis across retrieved paper metadata.
 * Explicitly framed as historical coverage, never a guarantee of future exam questions.
 */
export function analyzePaperCoverage(papers: PyqPaper[]) {
  const byExamType: Record<string, number> = {};
  const byYear: Record<string, number> = {};
  const keywords: Record<string, { count: number; years: Set<string> }> = {};

  const stop = new Set([
    "paper", "exam", "semester", "question", "srm", "end", "mid", "term",
    "regulation", "btech", "pdf", "and", "the", "for", "with", "from",
  ]);

  for (const p of papers) {
    const et = String(p.exam_type || p.session_label || "Unspecified").toUpperCase();
    byExamType[et] = (byExamType[et] ?? 0) + 1;
    const yr = String(p.year || p.exam_year || "Unknown");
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
