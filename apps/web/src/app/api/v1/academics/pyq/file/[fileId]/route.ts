import { NextResponse } from "next/server";
import { PYQ_API_BASE } from "@/lib/ai/pyq-client";

export const dynamic = "force-dynamic";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isAllowedPdfHost(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return false;
    const host = parsed.hostname.toLowerCase();
    return (
      host.endsWith(".r2.dev") ||
      host.endsWith(".srmist.edu.in") ||
      host === "srm-pyq-api.onrender.com"
    );
  } catch {
    return false;
  }
}

/**
 * In-app PDF streaming proxy for SRM PYQ files.
 * Strictly validates UUID fileId and upstream storage hostname against SSRF/traversal,
 * resolves the API's JSON download descriptor to the real PDF stream, and serves inline
 * so PDFs render directly inside Cadence's modal reader without leaving the app.
 */
export async function GET(
  req: Request,
  context: { params: Promise<{ fileId: string }> }
) {
  const { fileId } = await context.params;
  if (!UUID_RE.test(fileId)) {
    return NextResponse.json({ error: "Invalid file identifier" }, { status: 400 });
  }

  const reqUrl = new URL(req.url);
  const asAttachment = reqUrl.searchParams.get("download") === "1";

  try {
    const metaRes = await fetch(`${PYQ_API_BASE}/v1/files/${fileId}/download`, {
      method: "GET",
      redirect: "follow",
      signal: AbortSignal.timeout(20000),
    });

    if (!metaRes.ok || !metaRes.body) {
      return NextResponse.json(
        { error: `PYQ file unavailable (HTTP ${metaRes.status})` },
        { status: metaRes.status === 404 ? 404 : 502 }
      );
    }

    const metaType = (metaRes.headers.get("content-type") || "").toLowerCase();
    let pdfRes = metaRes;

    // Resolve JSON wrapper -> actual Cloudflare R2 PDF stream
    if (metaType.includes("application/json")) {
      const json = (await metaRes.json()) as {
        data?: { download_url?: string; url?: string; public_url?: string };
        download_url?: string;
        url?: string;
      };
      const targetUrl =
        json.data?.download_url ||
        json.data?.public_url ||
        json.data?.url ||
        json.download_url ||
        json.url ||
        "";

      if (!targetUrl || !isAllowedPdfHost(targetUrl)) {
        return NextResponse.json({ error: "Unsupported PDF storage host" }, { status: 502 });
      }

      pdfRes = await fetch(targetUrl, {
        method: "GET",
        redirect: "follow",
        signal: AbortSignal.timeout(30000),
      });

      if (!pdfRes.ok || !pdfRes.body) {
        return NextResponse.json(
          { error: `Stored PDF unavailable (HTTP ${pdfRes.status})` },
          { status: 502 }
        );
      }
    }

    const disposition = asAttachment
      ? `attachment; filename="srm-pyq-${fileId.slice(0, 8)}.pdf"`
      : `inline; filename="srm-pyq-${fileId.slice(0, 8)}.pdf"`;

    const headers = new Headers();
    headers.set("Content-Type", "application/pdf");
    headers.set("Content-Disposition", disposition);
    headers.set("Cache-Control", "public, max-age=86400, stale-while-revalidate=604800");
    headers.set("X-Frame-Options", "SAMEORIGIN");
    const cl = pdfRes.headers.get("content-length");
    if (cl) headers.set("Content-Length", cl);

    return new NextResponse(pdfRes.body, { status: 200, headers });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to stream PYQ PDF" },
      { status: 502 }
    );
  }
}
