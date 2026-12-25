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
}

export function getLlmConfig(): LlmConfig {
  const baseUrl = (process.env.LLM_BASE_URL || "http://127.0.0.1:31415/v1").replace(/\/+$/, "");
  const apiKey = process.env.LLM_API_KEY || "";
  const model = process.env.LLM_MODEL || "auto";
  const fallbackModel = process.env.LLM_FALLBACK_MODEL || "agnes-3.0-flash";
  const isLocalOnly = /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?/i.test(baseUrl);
  return { baseUrl, apiKey, model, fallbackModel, isLocalOnly };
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
      note: "LLM_API_KEY not set in server environment",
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
    return { ok: false, offline: true, content: "", tokensUsed: 0, toolTrace, error: "LLM_API_KEY missing" };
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
          max_tokens: params.maxTokens ?? 700,
          temperature: params.temperature ?? 0.2,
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

    // Keep the message as sent: some models need their thought_signature back.
    history.push(msg);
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
