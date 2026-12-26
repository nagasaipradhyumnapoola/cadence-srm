/**
 * Server-only OpenAI-compatible LLM adapter.
 * Connects to the configured FreeLLM endpoint via server environment variables.
 * NEVER imported by client components — API key stays strictly server-side.
 */

export interface ToolDef {
  type: "function";
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
}

export interface ChatMessage {
  role: "system" | "user" | "assistant" | "tool";
  content: string | null;
  tool_calls?: Array<{
    id: string;
    type: "function";
    function: { name: string; arguments: string };
    thought_signature?: string;
  }>;
  tool_call_id?: string;
  name?: string;
}

export interface LlmConfig {
  baseUrl: string;
  apiKey: string;
  model: string;
  fallbackModel: string;
  isLocalOnly: boolean;
  /** Sent with every request to this provider. */
  extra?: Record<string, unknown>;
  /** Words the model may use to think before it answers. They count towards its limit. */
  thinkingTokens?: number;
}

/**
 * Online providers that need nothing but a key. OpenRouter may only pick companies that do not keep what students ask.
 * Reasoning is kept short so an answer fits in the time a page waits.
 */
const PROVIDERS = {
  gemini: { baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai", model: "gemini-3.8-flash", fallbackModel: "gemini-3.5-flash-lite", thinkingTokens: 1500, extra: { reasoning_effort: "low" } },
  groq: { baseUrl: "https://api.groq.com/openai/v1", model: "openai/gpt-oss-120b", fallbackModel: "openai/gpt-oss-20b", thinkingTokens: 1500, extra: { reasoning_effort: "low" } },
  openrouter: { baseUrl: "https://openrouter.ai/api/v1", model: "openrouter/free", fallbackModel: "openrouter/free", thinkingTokens: 1500, extra: { provider: { data_collection: "deny" } } },
} as const;

/** Which provider a key belongs to, by the way it starts. */
function providerOf(key: string): keyof typeof PROVIDERS | null {
  if (key.startsWith("gsk_")) return "groq";
  if (key.startsWith("sk-or-")) return "openrouter";
  if (key.startsWith("AIza") || key.startsWith("AQ.")) return "gemini";
  return null;
}

export function getLlmConfig(): LlmConfig {
  const read = (name: string) => process.env[name]?.trim() || "";
  const baseUrl = (read("LLM_BASE_URL") || "http://127.0.0.1:31415/v1").replace(/\/+$/, "");
  const isLocalOnly = /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/|$)/i.test(baseUrl);

  // An address on someone's own PC means nothing to the hosted site, so there a provider key wins over it.
  if (!read("LLM_BASE_URL") || (isLocalOnly && process.env.VERCEL)) {
    const general = read("LLM_API_KEY");
    const keys: Array<[keyof typeof PROVIDERS | null, string]> = [
      ["gemini", read("GEMINI_API_KEY")],
      ["groq", read("GROQ_API_KEY")],
      ["openrouter", read("OPENROUTER_API_KEY")],
      [providerOf(general), general],
    ];
    const found = keys.find(([name, key]) => name && key);
    if (found) return { ...PROVIDERS[found[0]!], apiKey: found[1], isLocalOnly: false };
  }
  return { baseUrl, apiKey: read("LLM_API_KEY"), model: read("LLM_MODEL") || "auto", fallbackModel: read("LLM_FALLBACK_MODEL") || "agnes-3.0-flash", isLocalOnly };
}

export async function probeLlmHealth(): Promise<{
  reachable: boolean;
  baseUrl: string;
  modelCount?: number;
  isLocalOnly: boolean;
  note?: string;
}> {
  const cfg = getLlmConfig();
  if (!cfg.apiKey) {
    return {
      reachable: false,
      baseUrl: cfg.baseUrl,
      isLocalOnly: cfg.isLocalOnly,
      note: "No AI key set. Add GEMINI_API_KEY, GROQ_API_KEY or OPENROUTER_API_KEY.",
    };
  }
  try {
    const res = await fetch(`${cfg.baseUrl}/models`, {
      headers: { Authorization: `Bearer ${cfg.apiKey}` },
      signal: AbortSignal.timeout(3500),
      cache: "no-store",
    });
    if (!res.ok) {
      return {
        reachable: false,
        baseUrl: cfg.baseUrl,
        isLocalOnly: cfg.isLocalOnly,
        note: `HTTP ${res.status}`,
      };
    }
    const json = (await res.json()) as { data?: Array<{ available?: boolean }> };
    const avail = (json.data ?? []).filter((m) => m.available !== false).length;
    return { reachable: true, baseUrl: cfg.baseUrl, modelCount: avail, isLocalOnly: cfg.isLocalOnly };
  } catch (err) {
    return {
      reachable: false,
      baseUrl: cfg.baseUrl,
      isLocalOnly: cfg.isLocalOnly,
      note:
        cfg.isLocalOnly && process.env.VERCEL
          ? "Local 127.0.0.1 endpoint unreachable from Vercel cloud; expose via HTTPS tunnel or set LLM_BASE_URL."
          : err instanceof Error
            ? err.message
            : "Unreachable",
    };
  }
}

interface Completion {
  model?: string;
  usage?: { total_tokens?: number };
  choices?: Array<{ message?: ChatMessage }>;
}

const REQUEST_TIMEOUT_MS = 22000;
const TOTAL_BUDGET_MS = 45000;

export async function callLlmWithTools(params: {
  messages: ChatMessage[];
  tools?: ToolDef[];
  toolHandlers?: Record<string, (args: Record<string, unknown>) => Promise<unknown>>;
  maxToolRounds?: number;
  maxTokens?: number;
  temperature?: number;
}): Promise<{
  ok: boolean;
  content: string;
  model?: string;
  tokensUsed: number;
  toolTrace: Array<{ name: string; args: Record<string, unknown>; resultPreview: string }>;
  offline?: boolean;
  error?: string;
}> {
  const cfg = getLlmConfig();
  const toolTrace: Array<{ name: string; args: Record<string, unknown>; resultPreview: string }> = [];
  if (!cfg.apiKey) {
    return { ok: false, offline: true, content: "", tokensUsed: 0, toolTrace, error: "No AI key set" };
  }

  const history: ChatMessage[] = [...params.messages];
  const deadline = Date.now() + TOTAL_BUDGET_MS;
  const maxRounds = params.maxToolRounds ?? 3;
  let tokensUsed = 0;
  let model = cfg.model;
  let lastError = "";
  let unreachable = false;

  async function complete(useModel: string, withTools: boolean): Promise<ChatMessage | null> {
    const remaining = deadline - Date.now();
    if (remaining < 1500) {
      lastError ||= "Ran out of time";
      return null;
    }
    try {
      const res = await fetch(`${cfg.baseUrl}/chat/completions`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${cfg.apiKey}` },
        body: JSON.stringify({
          model: useModel,
          messages: history,
                    max_tokens: (params.maxTokens ?? 700) + (cfg.thinkingTokens ?? 0),
          temperature: params.temperature ?? 0.2,
          ...cfg.extra,
          ...(withTools ? { tools: params.tools, tool_choice: "auto" } : {}),
        }),
        signal: AbortSignal.timeout(Math.min(REQUEST_TIMEOUT_MS, remaining)),
      });
      if (!res.ok) {
        lastError = `LLM HTTP ${res.status}: ${(await res.text().catch(() => "")).slice(0, 180)}`;
        return null;
      }
      const data = (await res.json()) as Completion;
      tokensUsed += data.usage?.total_tokens ?? 0;
      const msg = data.choices?.[0]?.message;
      if (!msg || (!msg.content?.trim() && !msg.tool_calls?.length)) {
        lastError = "Empty LLM response";
        return null;
      }
      model = data.model || useModel;
      return msg;
    } catch (err) {
      lastError = err instanceof Error ? err.message : "LLM request failed";
      unreachable = true;
      return null;
    }
  }

  for (let round = 0; round <= maxRounds; round++) {
    const withTools = Boolean(params.tools?.length) && round < maxRounds;
    // Try the main model, then the fallback, then plain text for models that reject tools.
    const msg =
      (await complete(cfg.model, withTools)) ??
      (cfg.fallbackModel !== cfg.model ? await complete(cfg.fallbackModel, withTools) : null) ??
      (withTools ? await complete(cfg.model, false) : null);
    if (!msg) {
      return { ok: false, offline: unreachable, content: "", tokensUsed, toolTrace, error: lastError };
    }

    if (!msg.tool_calls?.length || !withTools) {
      const content = (msg.content ?? "").trim();
      return { ok: content.length > 0, content, model, tokensUsed, toolTrace, ...(content ? {} : { error: "Empty LLM response" }) };
    }

    // Tool calls go back exactly as they came: some models need their thought signature. Other extras are refused by some.
    history.push({ role: "assistant", content: msg.content ?? null, tool_calls: msg.tool_calls });
    const results = await Promise.all(
      msg.tool_calls.map(async (call) => {
        let args: Record<string, unknown> = {};
        try {
          args = JSON.parse(call.function.arguments || "{}") ?? {};
        } catch {
          args = {};
        }
        const handler = params.toolHandlers?.[call.function.name];
        let result: unknown = { error: `Unknown tool ${call.function.name}` };
        if (handler) {
          try {
            result = await handler(args);
          } catch (e) {
            result = { error: e instanceof Error ? e.message : "Tool failed" };
          }
        }
        return { call, args, text: JSON.stringify(result) ?? "null" };
      })
    );
    for (const { call, args, text } of results) {
      toolTrace.push({ name: call.function.name, args, resultPreview: text.slice(0, 260) });
      history.push({ role: "tool", tool_call_id: call.id, name: call.function.name, content: text.slice(0, 6000) });
    }
  }

  return { ok: false, content: "", tokensUsed, toolTrace, error: "Too many tool calls" };
}
