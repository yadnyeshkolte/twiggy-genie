import { createGateway } from "ai";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createGroq } from "@ai-sdk/groq";
import type { LanguageModelV4, LanguageModelV4CallOptions, LanguageModelV4StreamPart } from "@ai-sdk/provider";
import { DomainError } from "@/lib/errors";

/**
 * The model chain, tried in order. If a call fails before streaming starts (429, 5xx, missing key) it moves
 * to the next model. Ids are pinned (not "-latest" aliases) so eval numbers are reproducible.
 *
 * Gemini first: its free tier counts requests per model per day, so each Flash-Lite model below is a separate
 * daily allowance: AI Studio shows 500 a day and 15 a minute each for 3.5 and 3.1 Flash-Lite on the free tier (the
 * preview is not listed, so it may share 3.1's allowance). All three
 * completed a full search, add, preview turn when probed on 23 Dec 2026. Groq is the last resort: its free tier
 * is 100 requests a day and 8,000 tokens a minute per model, so it can only serve short turns.
 */
const list = (env: string | undefined, fallback: string) => (env ?? fallback).split(",").map((s) => s.trim()).filter(Boolean);
export const GEMINI_MODELS = list(process.env.GENIE_GEMINI_MODELS, "gemini-3.5-flash-lite,gemini-3.1-flash-lite,gemini-3.1-flash-lite-preview");
export const GROQ_MODELS = list(process.env.GENIE_GROQ_MODELS, "openai/gpt-oss-120b,openai/gpt-oss-20b");
// Vercel AI Gateway, off unless set (e.g. "openai/gpt-oss-120b"). It has $5/month of free credit, but only once a card
// is on the Vercel account; until then every call is refused, so it is opt-in. Auth is automatic on Vercel (OIDC).
export const GATEWAY_MODELS = list(process.env.GENIE_GATEWAY_MODELS, "");

/**
 * USD per 1M tokens, used to report cost in evals even when the free tier makes it ₹0. Estimates at the list
 * prices shown in the Vercel AI Gateway model list on 23 Dec 2026 (it passes provider list prices through with
 * no markup); Groq models at Groq's published rate. Check them against the providers' pages before quoting.
 */
export const PRICING_USD_PER_M: Record<string, { input: number; output: number }> = {
  "gemini-3.5-flash-lite": { input: 0.3, output: 2.5 },
  "gemini-3.1-flash-lite": { input: 0.25, output: 1.5 },
  "gemini-3.1-flash-lite-preview": { input: 0.25, output: 1.5 }, // assumed equal to the released model
  "openai/gpt-oss-120b": { input: 0.15, output: 0.6 },
  "openai/gpt-oss-20b": { input: 0.075, output: 0.3 },
};
export const USD_TO_INR = 85;

export function estimateCostInr(modelId: string, inputTokens = 0, outputTokens = 0): number {
  const p = PRICING_USD_PER_M[modelId] ?? { input: 0.3, output: 2.5 }; // unknown model: assume Flash-Lite pricing
  return ((inputTokens * p.input + outputTokens * p.output) / 1e6) * USD_TO_INR;
}

function gemini(): LanguageModelV4[] {
  const key = process.env.GOOGLE_GENERATIVE_AI_API_KEY;
  if (!key) return [];
  const google = createGoogleGenerativeAI({ apiKey: key });
  return GEMINI_MODELS.map((id) => google(id));
}

function groq(): LanguageModelV4[] {
  const key = process.env.GROQ_API_KEY;
  if (!key) return [];
  const provider = createGroq({ apiKey: key });
  return GROQ_MODELS.map((id) => provider(id));
}

function gateway(): LanguageModelV4[] {
  const provider = createGateway(); // reads AI_GATEWAY_API_KEY, or the OIDC token Vercel gives every deployment
  return GATEWAY_MODELS.map((id) => provider(id) as LanguageModelV4);
}

/**
 * Models that just failed with a rate limit or overload, and when to try them again. Without this, a model
 * that has used up its daily quota is still asked first on every step of every turn, adding a failed request
 * each time. Kept in memory, so it lasts as long as the server instance; a fresh instance simply re-learns it.
 */
const restingUntil = new Map<string, number>();
const isDailyQuota = (msg: string) => /per ?day|PerDay/i.test(msg);
const DAILY_QUOTA_REST_MS = 15 * 60_000; // daily quotas reset at midnight Pacific; recheck now and then
const BUSY_REST_MS = 30_000; // overloaded (503 "high demand"), or silent past FIRST_EVENT_TIMEOUT_MS

export function restAfterFailure(modelId: string, e: unknown, now = Date.now()) {
  const msg = e instanceof Error ? e.message : String(e);
  let ms: number | null = null;
  if (isDailyQuota(msg)) ms = DAILY_QUOTA_REST_MS;
  else if (rateLimitRetryMs(e) !== null) ms = rateLimitRetryMs(e); // short: the wait-and-retry round below needs it back
  else if (/high demand|overloaded|unavailable|\b503\b|timed out/i.test(msg)) ms = BUSY_REST_MS;
  if (ms) restingUntil.set(modelId, now + ms);
}

/** Models not resting right now, in chain order. If every model is resting, try them all rather than fail unasked. */
export function awake<T extends { modelId: string }>(models: T[], now = Date.now()): T[] {
  const ready = models.filter((m) => (restingUntil.get(m.modelId) ?? 0) <= now);
  return ready.length ? ready : models;
}

/** Milliseconds until the first resting model can be tried again (null if none is resting), for the "try again in" hint. */
export function msUntilAnyAwake(now = Date.now()): number | null {
  const waits = [...restingUntil.values()].map((t) => t - now).filter((ms) => ms > 0);
  return waits.length ? Math.min(...waits) : null;
}

export const clearRests = () => restingUntil.clear(); // for tests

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
 * How long a model may take to send its first real event before we give up on it and ask the next one.
 * A model that opened the connection and then went silent used to hold the request until Vercel's
 * 300-second limit, so the user got no reply at all (eval run 2, intent 4). Normal first events take a
 * few seconds, and five models at this limit still fit well inside 300 s.
 */
const FIRST_EVENT_TIMEOUT_MS = 30_000;

/**
 * Try models in order: if a call fails before streaming starts (429, 5xx, bad key, silence) it is retried
 * on the next one. Every call is recorded with the model that actually served it, so cost and latency
 * reports stay honest when the free tier pushes traffic to the fallback.
 */
export function withFallback(models: LanguageModelV4[], tracker?: UsageTracker, firstEventTimeoutMs = FIRST_EVENT_TIMEOUT_MS): LanguageModelV4 {
  const attempt = async <T>(fn: (m: LanguageModelV4) => PromiseLike<T>): Promise<{ model: LanguageModelV4; result: T }> => {
    let lastError: unknown;
    // Free tiers limit requests and tokens per minute. If every model is rate-limited, wait out the shortest
    // advertised delay once and go round again, so a burst costs a few seconds instead of the whole reply.
    for (let round = 0; round < 2; round++) {
      let waitMs = 0;
      const chain = awake(models);
      for (const [i, m] of chain.entries()) {
        try {
          return { model: m, result: await fn(m) };
        } catch (e) {
          lastError = e;
          restAfterFailure(m.modelId, e);
          const retry = rateLimitRetryMs(e);
          if (retry !== null) waitMs = waitMs ? Math.min(waitMs, retry) : retry;
          const next = chain[i + 1]?.modelId ?? (round === 0 && waitMs ? `a retry in ${Math.ceil(waitMs / 1000)}s` : "nothing");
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
        // Each attempt gets its own abort signal, so a silent model can be cut off without stopping the turn.
        // It still follows the caller's signal, so pressing Stop cancels the call too.
        const ctrl = new AbortController();
        const outer = options.abortSignal;
        outer?.addEventListener("abort", () => ctrl.abort(outer.reason), { once: true });
        const silent = new Error(`${m.modelId} timed out: no reply within ${firstEventTimeoutMs / 1000} s`);
        const timer = setTimeout(() => ctrl.abort(silent), firstEventTimeoutMs);
        const failFast = <T>(p: PromiseLike<T>) =>
          Promise.race([Promise.resolve(p), new Promise<never>((_, reject) => ctrl.signal.addEventListener("abort", () => reject(ctrl.signal.reason), { once: true }))]);
        try {
          const res = await failFast(m.doStream({ ...options, abortSignal: ctrl.signal }));
          // Some providers (Groq: tool_use_failed, overload) report failure as the first stream event instead
          // of an HTTP error. Peek past the preamble; if the first real event is an error, count it as a failed call.
          const reader = res.stream.getReader();
          const head: LanguageModelV4StreamPart[] = [];
          for (;;) {
            const { done, value } = await failFast(reader.read()).catch((e) => {
              reader.cancel().catch(() => {});
              throw e;
            });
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
        } finally {
          clearTimeout(timer);
        }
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
  if (isDailyQuota(msg)) return null; // a daily quota does not come back in seconds, whatever "retry in" says
  if (!/rate.?limit|429|quota|resource.?exhausted|too many requests|tokens per minute/i.test(msg)) return null;
  const s = msg.match(/(?:try again in|retry in|retryDelay"?:?\s*"?)\s*([\d.]+)\s*s/i);
  return Math.min(s ? Math.ceil(Number(s[1]) * 1000) + 250 : 3000, MAX_RATE_LIMIT_WAIT_MS);
}

export function genieModel(tracker?: UsageTracker): LanguageModelV4 {
  const available = [...gemini(), ...groq(), ...gateway()];
  if (available.length === 0) throw new DomainError("GENIE_UNAVAILABLE", "Genie is not connected to a language model on this server yet. The Twiggy MCP server and the cart and orders pages still work.");
  return withFallback(available, tracker);
}
