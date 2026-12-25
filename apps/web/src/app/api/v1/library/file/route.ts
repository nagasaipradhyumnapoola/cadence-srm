import { NextResponse } from "next/server";

const STORE = "https://pub-5b7cf09755c0424dbdfa7d26c045042e.r2.dev";
/** Only official papers, only from that one store. */
const PAPER_PATH = /^\/pyqs\/v1\/[\w.%-]+\/[\w.%-]+\.pdf$/i;

export async function GET(req: Request) {
  const path = new URL(req.url).searchParams.get("path") ?? "";
  if (!PAPER_PATH.test(path) || path.includes("..")) {
    return NextResponse.json({ error: "Unknown paper." }, { status: 400 });
  }
  try {
    const res = await fetch(`${STORE}${path}`, { signal: AbortSignal.timeout(20000), redirect: "error" });
    if (!res.ok || !res.body) return NextResponse.json({ error: "That paper is not available right now." }, { status: 502 });
    return new Response(res.body, {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": "inline",
        "Cache-Control": "public, max-age=86400, s-maxage=604800",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return NextResponse.json({ error: "That paper is not available right now." }, { status: 502 });
  }
}
