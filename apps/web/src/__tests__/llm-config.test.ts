import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { callLlmWithTools, getLlmConfig } from "@/lib/ai/client";

const NAMES = ["LLM_BASE_URL", "LLM_API_KEY", "LLM_MODEL", "LLM_FALLBACK_MODEL", "GEMINI_API_KEY", "GROQ_API_KEY", "OPENROUTER_API_KEY", "VERCEL"];

describe("choosing the AI", () => {
  beforeEach(() => NAMES.forEach((n) => vi.stubEnv(n, "")));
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
});
