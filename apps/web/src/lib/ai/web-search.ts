/**
 * Live web search for the assistant. Server only.
 *
 * Uses Tavily or Brave when a key is set. Without one it uses Tavily's official keyless access,
 * which is free but rate limited, so a busy site needs a key.
 * Results are written by strangers, so treat them as untrusted text.
 */

export interface WebResult {
  title: string;
  url: string;
  snippet: string;
  published: string | null;
  /** Whether SRM itself runs this site. A page that only calls itself official does not. */
  srm_official: boolean;
}

export interface WebSearchOutcome {
  provider: "tavily" | "brave";
  results: WebResult[];
  error?: string;
}

const CACHE_MS = 10 * 60 * 1000;
const CACHE_MAX = 200;
const TIMEOUT_MS = 8000;

const cache = new Map<string, { at: number; outcome: WebSearchOutcome }>();

/** Removes things that identify a student before a query leaves Cadence. */
export function cleanQuery(query: string): string {
  return query
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, " ")
    .replace(/\bRA\s?\d{8,}\b/gi, " ")
    .replace(/(?:\+?\d[\s-]?){10,}/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 200);
}

/** Questions whose answer changes over time, where stored data alone would mislead. */
export function needsLiveSearch(question: string): boolean {
  return /\b(results?|latest|news|announce\w*|notification|circular|hall ?tickets?|revaluation|arrears?|supplementary|convocation|placements?|admissions?|counselling|srmjeee|fees?|deadline|last date|this week|right now|currently|recent\w*|updates?|search|internet|online|google)\b/i.test(
    question
  );
}

export function webSearchProvider(): WebSearchOutcome["provider"] {
  if (!process.env.TAVILY_API_KEY && process.env.BRAVE_SEARCH_API_KEY) return "brave";
  return "tavily";
}

function plain(value: unknown, max: number): string {
  return String(value ?? "")
    .replace(/<[^>]*>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

interface SearchSize {
  results: number;
  chars: number;
}
const USUAL: SearchSize = { results: 6, chars: 700 };

function toResults(rows: Array<{ title?: unknown; url?: unknown; snippet?: unknown; published?: unknown }>, size: SearchSize): WebResult[] {
  const seen = new Set<string>();
  const results: WebResult[] = [];
  for (const row of rows) {
    const url = String(row.url ?? "");
    if (!/^https?:\/\//i.test(url) || !URL.canParse(url) || seen.has(url)) continue;
    seen.add(url);
    results.push({
      title: plain(row.title, 160) || new URL(url).hostname,
      url,
      snippet: plain(row.snippet, size.chars),
      published: row.published ? plain(row.published, 40) : null,
      srm_official: /(^|\.)srmist\.edu\.in$/i.test(new URL(url).hostname),
    });
  }
  return results.slice(0, size.results);
}

async function getJson(url: string, init?: RequestInit): Promise<unknown> {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS), cache: "no-store" });
  if (!res.ok) throw new Error(`Search returned HTTP ${res.status}`);
  return res.json();
}

async function tavily(query: string, size: SearchSize): Promise<WebResult[]> {
  const data = (await getJson("https://api.tavily.com/search", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(process.env.TAVILY_API_KEY
        ? { Authorization: `Bearer ${process.env.TAVILY_API_KEY}` }
        : { "X-Tavily-Access-Mode": "keyless" }),
    },
    body: JSON.stringify({ query, max_results: size.results, search_depth: "basic" }),
  })) as { results?: Array<{ title: string; url: string; content: string; published_date?: string }> };
  return toResults((data.results ?? []).map((r) => ({ ...r, snippet: r.content, published: r.published_date })), size);
}

async function brave(query: string, size: SearchSize): Promise<WebResult[]> {
  const qs = new URLSearchParams({ q: query, count: String(size.results), country: "IN" });
  const data = (await getJson(`https://api.search.brave.com/res/v1/web/search?${qs}`, {
    headers: { Accept: "application/json", "X-Subscription-Token": process.env.BRAVE_SEARCH_API_KEY ?? "" },
  })) as { web?: { results?: Array<{ title: string; url: string; description: string; age?: string }> } };
  return toResults((data.web?.results ?? []).map((r) => ({ ...r, snippet: r.description, published: r.age })), size);
}

export async function searchWeb(rawQuery: string, size: SearchSize = USUAL): Promise<WebSearchOutcome> {
  const provider = webSearchProvider();
  const query = cleanQuery(rawQuery);
  if (query.length < 3) return { provider, results: [], error: "The search needs a few words." };

  const key = `${provider}|${size.results}|${size.chars}|${query.toLowerCase()}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.outcome;

  try {
    const outcome = { provider, results: await { tavily, brave }[provider](query, size) };
    if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value!);
    cache.set(key, { at: Date.now(), outcome });
    return outcome;
  } catch (err) {
    console.error("Web search failed", provider, err instanceof Error ? err.message : err);
    return { provider, results: [], error: "Web search is not answering right now." };
  }
}
