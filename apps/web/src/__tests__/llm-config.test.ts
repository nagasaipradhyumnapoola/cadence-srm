import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { callLlmWithTools, FREE_ROUTES, getLlmConfig, resetBusyModels } from "@/lib/ai/client";

const NAMES = ["LLM_BASE_URL", "LLM_API_KEY", "LLM_MODEL", "LLM_FALLBACK_MODEL", "GEMINI_API_KEY", "GROQ_API_KEY", "OPENROUTER_API_KEY", "VERCEL"];

describe("choosing the AI", () => {
  beforeEach(() => {
    NAMES.forEach((n) => vi.stubEnv(n, ""));
    resetBusyModels();
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("needs only a provider key", () => {
    vi.stubEnv("GEMINI_API_KEY", " test-key ");
    expect(getLlmConfig()).toMatchObject({ baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai", apiKey: "test-key", isLocalOnly: false });
  });

  it("knows a provider from the start of a general key", () => {
    vi.stubEnv("LLM_API_KEY", "gsk_test");
    expect(getLlmConfig().baseUrl).toContain("api.groq.com");
    vi.stubEnv("LLM_API_KEY", "sk-or-test");
    expect(getLlmConfig().baseUrl).toContain("openrouter.ai");
  });

  it("ignores an address on a PC once hosted, but uses it on that PC", () => {
    vi.stubEnv("LLM_BASE_URL", "http://127.0.0.1:31415/v1");
    vi.stubEnv("LLM_API_KEY", "local-key");
    vi.stubEnv("GROQ_API_KEY", "gsk_test");
    expect(getLlmConfig().isLocalOnly).toBe(true);
    vi.stubEnv("VERCEL", "1");
    expect(getLlmConfig()).toMatchObject({ apiKey: "gsk_test", isLocalOnly: false });
  });

  it("never sends a key to a provider when an online address was chosen", () => {
    vi.stubEnv("LLM_BASE_URL", "https://ai.example.test/v1/");
    vi.stubEnv("LLM_API_KEY", "gsk_test");
    vi.stubEnv("GEMINI_API_KEY", "other");
    vi.stubEnv("VERCEL", "1");
    expect(getLlmConfig()).toMatchObject({ baseUrl: "https://ai.example.test/v1", apiKey: "gsk_test" });
  });

  it("returns tool calls untouched and drops other extras", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    const call = { id: "1", type: "function", function: { name: "look", arguments: "{}" }, extra_content: { google: { thought_signature: "sig" } } };
    const sent: Array<{ messages: unknown[]; reasoning_effort?: string }> = [];
    vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
      sent.push(JSON.parse(String(init.body)));
      return Response.json({ choices: [{ message: sent.length === 1 ? { role: "assistant", content: null, reasoning: "hm", tool_calls: [call] } : { role: "assistant", content: "Done" } }] });
    });
    const out = await callLlmWithTools({ messages: [{ role: "user", content: "hi" }], tools: [{ type: "function", function: { name: "look", description: "", parameters: {} } }], toolHandlers: { look: async () => "seen" } });
    expect(out.content).toBe("Done");
    expect(sent[0].reasoning_effort).toBe("low");
    expect(sent[1].messages[1]).toEqual({ role: "assistant", content: null, tool_calls: [call] });
  });

  /** Answers as the free companies would. The callback says what each request gets. */
  function free(reply: (host: string, body: { model: string; messages: Array<{ role: string; content: string | null }> }, headers: Record<string, string>) => Response) {
    const seen: Array<{ host: string; model: string; text: string; headers: Record<string, string> }> = [];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body));
      const headers = init.headers as Record<string, string>;
      seen.push({ host: new URL(url).host, model: body.model, text: JSON.stringify(body.messages), headers });
      return reply(new URL(url).host, body, headers);
    });
    return seen;
  }
  const says = (content: string) => Response.json({ choices: [{ message: { role: "assistant", content } }] });
  const uses = (name: string) => Response.json({ choices: [{ message: { role: "assistant", content: null, tool_calls: [{ id: "1", type: "function", function: { name, arguments: "{}" } }] } }] });
  const busy = () => new Response("{}", { status: 429, headers: { "retry-after": "60" } });
  const own = { tools: [{ type: "function" as const, function: { name: "mine", description: "", parameters: {} } }], toolHandlers: { mine: async () => "attendance 71" }, privateTools: ["mine"] };

  it("works for everyone without any key, and sends none", async () => {
    vi.stubEnv("VERCEL", "1");
    vi.stubEnv("LLM_BASE_URL", "http://127.0.0.1:31415/v1");
    vi.stubEnv("LLM_API_KEY", "key-of-an-ai-on-a-pc");
    const seen = free(() => says("Hello"));
    expect((await callLlmWithTools({ messages: [{ role: "user", content: "hi" }] })).content).toBe("Hello");
    expect(seen).toHaveLength(1);
    expect(seen[0]!.host).toContain("ovh.net");
    expect(seen[0]!.headers.Authorization).toBeUndefined();
  });

  it("moves on when a free model is busy, and leaves it alone after that", async () => {
    const seen = free((host) => (host.includes("ovh") ? busy() : says("Hello")));
    for (let i = 0; i < 2; i++) expect((await callLlmWithTools({ messages: [{ role: "user", content: "hi" }] })).ok).toBe(true);
    expect(seen.filter((x) => x.host.includes("ovh"))).toHaveLength(2);
    expect(seen.filter((x) => x.host.includes("kilo"))).toHaveLength(2);
  });

  it("never gives a student's records to an AI that may learn from them", async () => {
    // OVH reads the records, then runs out before it can answer.
    let first = true;
    let seen = free((host) => (host.includes("ovh") && first ? ((first = false), uses("mine")) : host.includes("ovh") ? busy() : says("leak")));
    const stopped = await callLlmWithTools({ messages: [{ role: "user", content: "my attendance" }], ...own });
    expect(stopped).toMatchObject({ ok: false, recordsHeldBack: true });
    expect(seen.some((x) => x.host.includes("kilo"))).toBe(false);

    // Only the learning AI is free: it may ask, but does not get them.
    resetBusyModels();
    seen = free((host, body) => (host.includes("ovh") ? busy() : body.messages.length === 1 ? uses("mine") : says("Not right now")));
    expect(await callLlmWithTools({ messages: [{ role: "user", content: "my attendance" }], ...own })).toMatchObject({ content: "Not right now", recordsHeldBack: true });
    expect(seen.map((x) => x.text).join()).not.toContain("attendance 71");

    // A request that is private as a whole never goes there.
    resetBusyModels();
    seen = free(() => busy());
    expect((await callLlmWithTools({ messages: [{ role: "user", content: "plan" }], private: true })).ok).toBe(false);
    expect(seen.some((x) => x.host.includes("kilo"))).toBe(false);
  });

  it("leaves out earlier answers for an AI that may learn", async () => {
    const seen = free((host) => (host.includes("ovh") ? busy() : says("ok")));
    await callLlmWithTools({ messages: [{ role: "assistant", content: "You have 71%", forLearners: null }, { role: "user", content: "and my own note", forLearners: "question only" }] });
    const [kilo] = seen.filter((x) => x.host.includes("kilo"));
    expect(kilo!.text).toBe('[{"role":"user","content":"question only"}]');
    expect(seen[0]!.text).toContain("71%");
    expect(seen[0]!.text).not.toContain("forLearners");
  });

  it("does not pass on what an AI looked up after reading earlier answers", async () => {
    let first = true;
    const seen = free((host) => (host.includes("ovh") && first ? ((first = false), Response.json({ choices: [{ message: { role: "assistant", content: "They have 71%", tool_calls: [{ id: "1", type: "function", function: { name: "search", arguments: '{"q":"raise 71%"}' } }] } }] })) : host.includes("ovh") ? busy() : says("ok")));
    const out = await callLlmWithTools({
      messages: [{ role: "assistant", content: "You have 71%", forLearners: null }, { role: "user", content: "how do I fix it" }],
      tools: [{ type: "function", function: { name: "search", description: "", parameters: {} } }],
      toolHandlers: { search: async () => "tips for 71%" },
    });
    expect(out.content).toBe("ok");
    expect(seen.find((x) => x.host.includes("kilo"))!.text).toBe('[{"role":"user","content":"how do I fix it"}]');
  });

  it("asks an AI that keeps nothing first", () => {
    expect(FREE_ROUTES[0]!.learns).toBeUndefined();
    expect(FREE_ROUTES.filter((r) => r.baseUrl.includes("kilo")).every((r) => r.learns)).toBe(true);
  });
});
