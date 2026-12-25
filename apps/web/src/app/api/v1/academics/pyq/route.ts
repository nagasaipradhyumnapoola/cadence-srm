import { NextResponse } from "next/server";
import { analyzePaperCoverage, checkPyqHealth, fetchCoursePapers, fetchPyqCourses } from "@/lib/ai/pyq-client";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const mode = url.searchParams.get("mode") || "courses";
  const courseCode = url.searchParams.get("course_code") || "";
  const query = url.searchParams.get("q") || "";
  const cursor = url.searchParams.get("cursor") || undefined;
  const limit = Number(url.searchParams.get("limit") || 30);

  if (mode === "health") {
    return NextResponse.json(await checkPyqHealth());
  }

  if (mode === "papers" && courseCode.trim()) {
    const result = await fetchCoursePapers(courseCode);
    const analysis = analyzePaperCoverage(result.papers);
    return NextResponse.json({
      source: "https://srm-pyq-api.onrender.com",
      course_code: courseCode.toUpperCase(),
      course: result.course,
      papers: result.papers,
      analysis,
      error: result.error ?? null,
    });
  }

  const list = await fetchPyqCourses({ query, limit, cursor });
  return NextResponse.json({
    source: "https://srm-pyq-api.onrender.com",
    courses: list.data,
    has_more: list.hasMore,
    next_cursor: list.nextCursor,
    error: list.error ?? null,
  });
}
