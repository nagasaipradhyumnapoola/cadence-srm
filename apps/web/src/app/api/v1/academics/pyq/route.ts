import { NextResponse } from "next/server";
import {
  analyzePaperCoverage,
  checkPyqHealth,
  fetchCoursePapers,
  fetchPaperFiles,
  fetchPyqCourses,
} from "@/lib/ai/pyq-client";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const mode = url.searchParams.get("mode") || "courses";
  const courseCode = url.searchParams.get("course_code") || "";
  const paperId = url.searchParams.get("paper_id") || "";
  const query = url.searchParams.get("q") || "";
  const cursor = url.searchParams.get("cursor") || undefined;
  const live = url.searchParams.get("live") === "1";
  const limit = Number(url.searchParams.get("limit") || 40);

  if (mode === "health") {
    return NextResponse.json(await checkPyqHealth());
  }

  if (mode === "paper_files" && paperId.trim()) {
    const files = await fetchPaperFiles(paperId.trim());
    return NextResponse.json({ paper_id: paperId.trim(), files });
  }

  if (mode === "papers" && courseCode.trim()) {
    const result = await fetchCoursePapers(courseCode);
    const analysis = analyzePaperCoverage(result.papers);
    return NextResponse.json({
      source: "https://srm-pyq-api.onrender.com",
      course_code: result.course?.course_code ?? courseCode.toUpperCase(),
      course: result.course,
      papers: result.papers,
      analysis,
      error: result.error ?? null,
    });
  }

  const list = await fetchPyqCourses({ query, limit, cursor, live });
  return NextResponse.json({
    source: "https://srm-pyq-api.onrender.com",
    total_indexed: list.totalIndexed,
    total_matching: list.totalMatching,
    courses: list.data,
    has_more: list.hasMore,
    next_cursor: list.nextCursor,
    error: list.error ?? null,
  });
}
