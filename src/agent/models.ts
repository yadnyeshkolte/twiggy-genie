import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createGroq } from "@ai-sdk/groq";
import type { LanguageModelV4, LanguageModelV4CallOptions, LanguageModelV4StreamPart } from "@ai-sdk/provider";
import { DomainError } from "@/lib/errors";

/**
 * Primary: Gemini Flash-Lite (free tier). Fallbacks: two Groq models. Free tiers rate-limit, so if a call
 * fails before streaming starts (429, 5xx, missing key) it is retried on the next model in the chain.
 */
// Pinned ids (not "-latest" aliases) so eval numbers are reproducible. Chosen on 21 Dec 2026 by probing a real
// Genie request: full Flash models were overloaded / out of free quota, Flash-Lite completed the whole flow.
export const PRIMARY_MODEL = process.env.GENIE_MODEL ?? "gemini-3.5-flash-lite";
export const FALLBACK_MODEL = process.env.GENIE_FALLBACK_MODEL ?? "openai/gpt-oss-120b";
export const SECOND_FALLBACK_MODEL = process.env.GENIE_SECOND_FALLBACK_MODEL ?? "openai/gpt-oss-20b";

/**
 * USD per 1M tokens, used to report cost in evals even when the free tier makes it ₹0. These are
 * assumptions to check against the providers' current price pages: Flash-Lite is priced like the
 * published Gemini Flash-Lite tier, gpt-oss-120b at Groq's published rate.
 */
export const PRICING_USD_PER_M: Record<string, { input: number; output: number }> = {
  "gemini-3.5-flash-lite": { input: 0.1, output: 0.4 },
  "openai/gpt-oss-120b": { input: 0.15, output: 0.6 },
  "openai/gpt-oss-20b": { input: 0.075, output: 0.3 },
};
export const USD_TO_INR = 85;

export function estimateCostInr(modelId: string, inputTokens = 0, outputTokens = 0): number {
  const p = PRICING_USD_PER_M[modelId] ?? { input: 0.3, output: 2.5 }; // unknown model: assume Flash pricing
  return ((inputTokens * p.input + outputTokens * p.output) / 1e6) * USD_TO_INR;
}

function primary(): LanguageModelV4 | null {
  const key = process.env.GOOGLE_GENERATIVE_AI_API_KEY;
  return key ? createGoogleGenerativeAI({ apiKey: key })(PRIMARY_MODEL) : null;
}

/** Groq models, each with its own per-minute token quota on the free tier. */
function fallbacks(): LanguageModelV4[] {
  const key = process.env.GROQ_API_KEY;
  if (!key) return [];
  const groq = createGroq({ apiKey: key });
  return [...new Set([FALLBACK_MODEL, SECOND_FALLBACK_MODEL])].map((id) => groq(id));
}

/** Per-request record of which model actually served each LLM call, with its token usage. */
export type UsageTracker = { calls: { model: string; inputTokens: number; outputTokens: number }[] };

export const newTracker = (): UsageTracker => ({ calls: [] });

export function trackerSummary(t: UsageTracker) {
  const inputTokens = t.calls.reduce((n, c) => n + c.inputTokens, 0);
  const outputTokens = t.calls.reduce((n, c) => n + c.outputTokens, 0);
  const costInr = t.calls.reduce((n, c) => n + estimateCostInr(c.model, c.inputTokens, c.outputTokens), 0);
  return { models: [...new Set(t.calls.map((c) => c.model))], llmCalls: t.calls.length, inputTokens, outputTokens, costInr };
}

type V4Usage = { inputTokens?: { total?: number }; outputTokens?: { total?: number } };
const record = (t: UsageTracker | undefined, model: string, usage: V4Usage | undefined) =>
  t?.calls.push({ model, inputTokens: usage?.inputTokens?.total ?? 0, outputTokens: usage?.outputTokens?.total ?? 0 });

/**
 * Try models in order: if a call fails before streaming starts (429, 5xx, bad key) it is retried on the
 * next one. Every call is recorded with the model that actually served it, so cost and latency reports
 * stay honest when the free tier pushes traffic to the fallback.
 */
export function withFallback(models: LanguageModelV4[], tracker?: UsageTracker): LanguageModelV4 {
  const attempt = async <T>(fn: (m: LanguageModelV4) => PromiseLike<T>): Promise<{ model: LanguageModelV4; result: T }> => {
    let lastError: unknown;
    // Free tiers limit requests and tokens per minute. If every model is rate-limited, wait out the shortest
    // advertised delay once and go round again, so a burst costs a few seconds instead of the whole reply.
    for (let round = 0; round < 2; round++) {
      let waitMs = 0;
      for (const [i, m] of models.entries()) {
        try {
          return { model: m, result: await fn(m) };
        } catch (e) {
          lastError = e;
          const retry = rateLimitRetryMs(e);
          if (retry !== null) waitMs = waitMs ? Math.min(waitMs, retry) : retry;
          const next = models[i + 1]?.modelId ?? (round === 0 && waitMs ? `a retry in ${Math.ceil(waitMs / 1000)}s` : "nothing");
          console.warn(`[genie] ${m.modelId} failed (${(e as Error).message?.slice(0, 120)}); trying ${next}`);
        }
      }
      if (!waitMs || round === 1) break;
      await new Promise((r) => setTimeout(r, waitMs));
    }
    throw lastError;
  };
  return {
    specificationVersion: "v4",
    provider: models.map((m) => m.provider).join("+"),
    modelId: models[0].modelId,
    supportedUrls: {},
    doGenerate: async (options: LanguageModelV4CallOptions) => {
      const { model, result } = await attempt((m) => m.doGenerate(options));
      record(tracker, model.modelId, result.usage as V4Usage);
      return result;
    },
    doStream: async (options: LanguageModelV4CallOptions) => {
      const { model, result } = await attempt(async (m) => {
        const res = await m.doStream(options);
        // Some providers (Groq: tool_use_failed, overload) report failure as the first stream event instead
        // of an HTTP error. Peek past the preamble; if the first real event is an error, count it as a failed call.
        const reader = res.stream.getReader();
        const head: LanguageModelV4StreamPart[] = [];
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          head.push(value);
          if (value.type === "error") {
            reader.cancel().catch(() => {});
            throw value.error instanceof Error ? value.error : new Error(String((value.error as { message?: string })?.message ?? value.error));
          }
          if (value.type !== "stream-start" && value.type !== "response-metadata") break;
        }
        const replay = new ReadableStream<LanguageModelV4StreamPart>({
          start(controller) {
            head.forEach((p) => controller.enqueue(p));
          },
          async pull(controller) {
            const { done, value } = await reader.read();
            if (done) controller.close();
            else controller.enqueue(value);
          },
          cancel(reason) {
            return reader.cancel(reason);
          },
        });
        return { ...res, stream: replay };
      });
      const stream = result.stream.pipeThrough(
        new TransformStream({
          transform(part, controller) {
            if (part.type === "finish") record(tracker, model.modelId, part.usage as V4Usage);
            controller.enqueue(part);
          },
        }),
      );
      return { ...result, stream };
    },
  };
}

const MAX_RATE_LIMIT_WAIT_MS = 8000;

/** If the error is a rate limit, how long to wait before retrying (capped); otherwise null. */
export function rateLimitRetryMs(e: unknown): number | null {
  const msg = e instanceof Error ? e.message : String(e);
  if (/request too large|reduce your message size/i.test(msg)) return null; // waiting will not shrink the request
  if (!/rate.?limit|429|quota|resource.?exhausted|too many requests|tokens per minute/i.test(msg)) return null;
  const s = msg.match(/(?:try again in|retry in|retryDelay"?:?\s*"?)\s*([\d.]+)\s*s/i);
  return Math.min(s ? Math.ceil(Number(s[1]) * 1000) + 250 : 3000, MAX_RATE_LIMIT_WAIT_MS);
}

export function genieModel(tracker?: UsageTracker): LanguageModelV4 {
  const available = [primary(), ...fallbacks()].filter((m): m is LanguageModelV4 => m !== null);
  if (available.length === 0) throw new DomainError("GENIE_UNAVAILABLE", "Genie is not connected to a language model on this server yet. The Twiggy MCP server and the cart and orders pages still work.");
  return withFallback(available, tracker);
}
