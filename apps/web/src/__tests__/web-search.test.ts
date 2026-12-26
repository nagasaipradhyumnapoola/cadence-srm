import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanQuery, needsLiveSearch, searchWeb } from "@/lib/ai/web-search";

const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

beforeEach(() => {
  vi.stubEnv("TAVILY_API_KEY", "");
  vi.stubEnv("BRAVE_SEARCH_API_KEY", "");
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("web search", () => {
  it("keeps student details out of the query", () => {
    const q = cleanQuery("results for RA2211003010123 ab1234@srmist.edu.in +91 98765 43210 semester 5");
    expect(q).toBe("results for semester 5");
  });

  it("knows which questions need the web", () => {
    expect(needsLiveSearch("when are results coming")).toBe(true);
    expect(needsLiveSearch("explain deadlock")).toBe(false);
  });

  it("returns clean results and drops unsafe links and repeats", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      reply({
        results: [
          { title: "<b>Results</b> &amp; dates", url: "https://srmist.edu.in/a", content: "Out <script>x</script>soon", published_date: "2026-12-20" },
          { title: "again", url: "https://srmist.edu.in/a", content: "" },
          { title: "bad", url: "javascript:alert(1)", content: "" },
        ],
      })
    );
    vi.stubGlobal("fetch", fetchMock);
    const first = await searchWeb("srm results date one");
    expect(first.results).toEqual([{ title: "Results & dates", url: "https://srmist.edu.in/a", snippet: "Out xsoon", published: "2026-12-20", srm_official: true }]);
    await searchWeb("srm results date one");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("says so when the search fails, and tries again next time", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(reply({}, 429)).mockResolvedValueOnce(reply({ results: [{ title: "ok", url: "https://a.in", content: "x" }] }));
    vi.stubGlobal("fetch", fetchMock);
    expect((await searchWeb("srm hall ticket two")).error).toBeTruthy();
    expect((await searchWeb("srm hall ticket two")).results).toHaveLength(1);
  });

  it("uses Brave when only its key is set", async () => {
    vi.stubEnv("BRAVE_SEARCH_API_KEY", "test-key");
    const fetchMock = vi.fn().mockResolvedValue(reply({ web: { results: [{ title: "t", url: "https://b.in", description: "d" }] } }));
    vi.stubGlobal("fetch", fetchMock);
    const out = await searchWeb("brave query three");
    expect(out.provider).toBe("brave");
    expect(String(fetchMock.mock.calls[0][0])).toContain("api.search.brave.com");
  });
});

it("calls only SRM's own sites official", async () => {
  const urls = ["https://www.srmist.edu.in/x", "https://srmist.edu.in.example.com/x", "https://notsrmist.edu.in/x", "https://www.instagram.com/srm"];
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ results: urls.map((url) => ({ title: "t", url, content: "c" })) })));
  expect((await searchWeb("which sites are official")).results.map((r) => r.srm_official)).toEqual([true, false, false, false]);
  vi.unstubAllGlobals();
});
