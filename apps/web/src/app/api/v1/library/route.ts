import { NextResponse } from "next/server";
import { LIBRARY_INFO, getSubject, matchCourse, searchLibrary } from "@/lib/study-library";

const CACHE = { "Cache-Control": "public, max-age=300, s-maxage=86400" };

/** Notes and past papers. `subject` returns one subject, `course` matches a student's courses, otherwise it searches. */
export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;

  const slug = params.get("subject");
  if (slug) {
    const subject = getSubject(slug);
    if (!subject) return NextResponse.json({ error: "That subject is not in the library." }, { status: 404 });
    return NextResponse.json({ subject }, { headers: CACHE });
  }

  const courses = params.getAll("course").slice(0, 20);
  if (courses.length) {
    const matches = courses.map((c) => {
      const [code, ...title] = c.slice(0, 200).split("|");
      return { code, subject: matchCourse(code, title.join(" ")) };
    });
    return NextResponse.json({ matches });
  }

  const semester = Number(params.get("semester"));
  const limit = Number(params.get("limit"));
  const result = searchLibrary({
    q: (params.get("q") ?? "").slice(0, 100),
    semester: semester >= 1 && semester <= 8 ? semester : undefined,
    limit: limit >= 1 && limit <= 60 ? Math.floor(limit) : 30,
  });
  return NextResponse.json({ info: LIBRARY_INFO, ...result }, { headers: CACHE });
}
