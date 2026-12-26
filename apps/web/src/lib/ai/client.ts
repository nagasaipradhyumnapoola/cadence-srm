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
  /** What an AI that may learn from its input gets to read instead. Null leaves the message out. */
  forLearners?: string | null;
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

/** One model at one company. */
export interface LlmRoute {
  baseUrl: string;
  model: string;
  apiKey?: string;
  extra?: Record<string, unknown>;
  thinkingTokens?: number;
  /** The company may train on what it is sent, so it never gets a student's own records. */
  learns?: boolean;
}

const OVH = { baseUrl: "https://oai.endpoints.kepler.ai.cloud.ovh.net/v1", thinkingTokens: 1500 };
const KILO = { baseUrl: "https://api.kilo.ai/api/gateway/v1", thinkingTokens: 1500, learns: true };

/**
 * Free models that need no key, the same ones FreeLLM uses, for when nothing else is set. OVH keeps nothing, so it goes
 * first, but it allows very few questions. Each company counts per address, so a busy one is skipped until it allows more.
 */
export const FREE_ROUTES: LlmRoute[] = [
  { ...OVH, model: "Qwen3.8-27B", extra: { reasoning_effort: "low" } },
  { ...OVH, model: "gpt-oss-120b", extra: { reasoning_effort: "low" } },
  { ...KILO, model: "upstage/solar-mini-4-5-free" },
  { ...KILO, model: "kilo-auto/free" },
  { ...KILO, model: "recursive/flint-v1.1:free" },
];

/** Until when a free model has asked to be left alone. */
const busyUntil = new Map<string, number>();

/** Forget which models were busy. Only tests need this. */
export function resetBusyModels(): void {
  busyUntil.clear();
}

function getLlmRoutes(cfg: LlmConfig): LlmRoute[] {
  if (!cfg.apiKey) return FREE_ROUTES;
  const main = { baseUrl: cfg.baseUrl, apiKey: cfg.apiKey, extra: cfg.extra, thinkingTokens: cfg.thinkingTokens };
  return [...new Set([cfg.model, cfg.fallbackModel])].map((model) => ({ ...main, model }));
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
    // The key of an AI on someone's PC is no use here either.
    if (process.env.VERCEL) return { baseUrl: OVH.baseUrl, apiKey: "", model: "free", fallbackModel: "free", isLocalOnly: false };
  }
  return { baseUrl, apiKey: read("LLM_API_KEY"), model: read("LLM_MODEL") || "auto", fallbackModel: read("LLM_FALLBACK_MODEL") || "agnes-3.0-flash", isLocalOnly };
}

export async function probeLlmHealth(): Promise<{
  reachable: boolean;
  baseUrl: string;
  modelCount?: number;
  isLocalOnly: boolean;
  free?: boolean;
  note?: string;
}> {
  const found = getLlmConfig();
  const free = !found.apiKey;
  const cfg = free ? { ...found, baseUrl: OVH.baseUrl, isLocalOnly: false } : found;
  try {
    const res = await fetch(`${cfg.baseUrl}/models`, {
      headers: free ? {} : { Authorization: `Bearer ${cfg.apiKey}` },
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
    return { reachable: true, baseUrl: cfg.baseUrl, modelCount: avail, isLocalOnly: cfg.isLocalOnly, free };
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
  /** Everything here is about one student, so it only goes to an AI that does not learn from it. */
  private?: boolean;
  /** Tools that read the student's own records. */
  privateTools?: string[];
}): Promise<{
  ok: boolean;
  content: string;
  model?: string;
  tokensUsed: number;
  toolTrace: Array<{ name: string; args: Record<string, unknown>; resultPreview: string }>;
  offline?: boolean;
  /** The student's records were wanted, but no AI that may read them was free. */
  recordsHeldBack?: boolean;
  error?: string;
}> {
  const cfg = getLlmConfig();
  const toolTrace: Array<{ name: string; args: Record<string, unknown>; resultPreview: string }> = [];
  const routes = getLlmRoutes(cfg);
  let isPrivate = params.private ?? false;
  let answeredBy: LlmRoute | null = null;
  let recordsHeldBack = false;

  const history: ChatMessage[] = [...params.messages];
  const deadline = Date.now() + TOTAL_BUDGET_MS;
  const maxRounds = params.maxToolRounds ?? 3;
  let tokensUsed = 0;
  let model = routes[0]!.model;
  let lastError = "";
  let unreachable = false;

  async function complete(route: LlmRoute, withTools: boolean): Promise<ChatMessage | null> {
    const id = `${route.baseUrl} ${route.model}`;
    if ((busyUntil.get(id) ?? 0) > Date.now()) {
      lastError ||= "Free models are busy";
      return null;
    }
    const remaining = deadline - Date.now();
    if (remaining < 1500) {
      lastError ||= "Ran out of time";
      return null;
    }
    try {
      const res = await fetch(`${route.baseUrl}/chat/completions`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(route.apiKey ? { Authorization: `Bearer ${route.apiKey}` } : {}) },
        body: JSON.stringify({
          model: route.model,
          messages: history.flatMap(({ forLearners, ...message }) =>
            !route.learns || forLearners === undefined ? [message] : forLearners === null ? [] : [{ ...message, content: forLearners }]
          ),
          max_tokens: (params.maxTokens ?? 700) + (route.thinkingTokens ?? 0),
          temperature: params.temperature ?? 0.2,
          ...route.extra,
          ...(withTools ? { tools: params.tools, tool_choice: "auto" } : {}),
        }),
        signal: AbortSignal.timeout(Math.min(REQUEST_TIMEOUT_MS, remaining)),
      });
      if (!res.ok) {
        if (res.status === 429 && !route.apiKey) {
          const wait = Number(res.headers.get("retry-after")) || 20;
          busyUntil.set(id, Date.now() + Math.min(wait, 3600) * 1000);
        }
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
      model = data.model || route.model;
      answeredBy = route;
      return msg;
    } catch (err) {
      lastError = err instanceof Error ? err.message : "LLM request failed";
      unreachable = true;
      return null;
    }
  }

  for (let round = 0; round <= maxRounds; round++) {
    const withTools = Boolean(params.tools?.length) && round < maxRounds;
    const allowed = routes.filter((route) => !isPrivate || !route.learns);
    let msg: ChatMessage | null = null;
    for (const route of allowed) if ((msg = await complete(route, withTools))) break;
    // Some models refuse tools, so end with plain text.
    if (!msg && withTools) msg = await complete(allowed[0]!, false);
    if (!msg) {
      return { ok: false, offline: unreachable, content: "", tokensUsed, toolTrace, error: lastError, recordsHeldBack: isPrivate && allowed.length < routes.length };
    }

    if (!msg.tool_calls?.length || !withTools) {
      const content = (msg.content ?? "").trim();
      return { ok: content.length > 0, content, model, tokensUsed, toolTrace, recordsHeldBack, ...(content ? {} : { error: "Empty LLM response" }) };
    }

    // Tool calls go back exactly as they came: some models need their thought signature. Other extras are refused by some.
    // An AI that saw more than a learning one may see can repeat it in what it looks up, so that step stays out as a whole.
    const sawMore = !(answeredBy as LlmRoute | null)?.learns && history.some((m) => m.forLearners !== undefined && m.forLearners !== m.content);
    const hidden = sawMore ? { forLearners: null } : {};
    history.push({ role: "assistant", content: msg.content ?? null, tool_calls: msg.tool_calls, ...hidden });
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
        const own = params.privateTools?.includes(call.function.name);
        if (own && answeredBy?.learns) {
          recordsHeldBack = true;
          result = { unavailable: "The student's own records cannot be read right now. Say so, and send them to the Academics page." };
        } else if (handler) {
          if (own) isPrivate = true;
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
      history.push({ role: "tool", tool_call_id: call.id, name: call.function.name, content: text.slice(0, 6000), ...hidden });
    }
  }

  return { ok: false, content: "", tokensUsed, toolTrace, error: "Too many tool calls" };
}
