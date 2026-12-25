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
  if (!cfg.apiKey) {
    return { ok: false, offline: true, content: "", tokensUsed: 0, toolTrace: [], error: "LLM_API_KEY missing" };
  }

  const history: ChatMessage[] = [...params.messages];
  const toolTrace: Array<{ name: string; args: Record<string, unknown>; resultPreview: string }> = [];
  let tokensUsed = 0;
  let lastModel = cfg.model;
  const maxRounds = params.maxToolRounds ?? 3;

  for (let round = 0; round <= maxRounds; round++) {
    try {
      const payload: Record<string, unknown> = {
        model: round === 0 ? cfg.model : cfg.model,
        messages: history,
        max_tokens: params.maxTokens ?? 700,
        temperature: params.temperature ?? 0.2,
      };
      if (params.tools?.length && round < maxRounds) {
        payload.tools = params.tools;
        payload.tool_choice = "auto";
      }

      const res = await fetch(`${cfg.baseUrl}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${cfg.apiKey}`,
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(22000),
      });

      if (!res.ok) {
        const text = await res.text().catch(() => "");
        // If router rejected tool calling on selected model, retry once without tools using grounded context
        if (payload.tools && (res.status === 400 || res.status === 429)) {
          const plainRes = await fetch(`${cfg.baseUrl}/chat/completions`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${cfg.apiKey}`,
            },
            body: JSON.stringify({
              model: cfg.model,
              messages: history,
              max_tokens: params.maxTokens ?? 700,
              temperature: params.temperature ?? 0.2,
            }),
            signal: AbortSignal.timeout(22000),
          });
          if (plainRes.ok) {
            const plainData = (await plainRes.json()) as {
              model?: string;
              usage?: { total_tokens?: number };
              choices?: Array<{ message?: ChatMessage }>;
            };
            const pMsg = plainData.choices?.[0]?.message;
            if (pMsg?.content?.trim()) {
              return {
                ok: true,
                content: pMsg.content.trim(),
                model: plainData.model || cfg.model,
                tokensUsed: tokensUsed + (plainData.usage?.total_tokens ?? 0),
                toolTrace,
              };
            }
          }
        }
        return {
          ok: false,
          content: "",
          tokensUsed,
          toolTrace,
          error: `LLM HTTP ${res.status}: ${text.slice(0, 180)}`,
        };
      }

      const data = (await res.json()) as {
        model?: string;
        usage?: { total_tokens?: number };
        choices?: Array<{ message?: ChatMessage }>;
      };
      lastModel = data.model || lastModel;
      tokensUsed += data.usage?.total_tokens ?? 0;

      const msg = data.choices?.[0]?.message;
      if (!msg) {
        return { ok: false, content: "", tokensUsed, toolTrace, error: "Empty LLM response" };
      }

      // Preserve assistant message including thought_signature if present
      history.push(msg);

      if (msg.tool_calls?.length && params.toolHandlers && round < maxRounds) {
        for (const tc of msg.tool_calls) {
          const fnName = tc.function.name;
          let args: Record<string, unknown> = {};
          try {
            args = JSON.parse(tc.function.arguments || "{}");
          } catch {
            args = {};
          }
          const handler = params.toolHandlers[fnName];
          let toolResult: unknown = { error: `Unknown tool ${fnName}` };
          if (handler) {
            try {
              toolResult = await handler(args);
            } catch (e) {
              toolResult = { error: e instanceof Error ? e.message : "Tool execution failed" };
            }
          }
          const serialized = JSON.stringify(toolResult);
          toolTrace.push({
            name: fnName,
            args,
            resultPreview: serialized.slice(0, 260),
          });
          history.push({
            role: "tool",
            tool_call_id: tc.id,
            name: fnName,
            content: serialized.slice(0, 4000),
          });
        }
        continue;
      }

      return {
        ok: true,
        content: (msg.content ?? "").trim(),
        model: lastModel,
        tokensUsed,
        toolTrace,
      };
    } catch (err) {
      return {
        ok: false,
        offline: true,
        content: "",
        tokensUsed,
        toolTrace,
        error: err instanceof Error ? err.message : "LLM request failed",
      };
    }
  }

  return {
    ok: false,
    content: "",
    tokensUsed,
    toolTrace,
    error: "Exceeded max tool-call rounds",
  };
}
