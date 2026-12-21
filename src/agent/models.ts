import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createGroq } from "@ai-sdk/groq";
import type { LanguageModelV4, LanguageModelV4CallOptions } from "@ai-sdk/provider";
import { DomainError } from "@/lib/errors";

/**
 * Primary: Gemini Flash (free tier). Fallback: Groq. Free tiers rate-limit, so if the primary call
 * fails before streaming starts (429, 5xx, missing key) we retry the same call on the fallback.
 */
export const PRIMARY_MODEL = process.env.GENIE_MODEL ?? "gemini-flash-latest";
export const FALLBACK_MODEL = process.env.GENIE_FALLBACK_MODEL ?? "openai/gpt-oss-120b";

/** USD per 1M tokens at list price, used to report cost in evals even when the free tier makes it ₹0. */
export const PRICING_USD_PER_M: Record<string, { input: number; output: number }> = {
  "gemini-flash-latest": { input: 0.3, output: 2.5 },
  "gemini-2.5-flash": { input: 0.3, output: 2.5 },
  "openai/gpt-oss-120b": { input: 0.15, output: 0.6 },
  "llama-3.3-70b-versatile": { input: 0.59, output: 0.79 },
};
export const USD_TO_INR = 85;

export function estimateCostInr(modelId: string, inputTokens = 0, outputTokens = 0): number {
  const p = PRICING_USD_PER_M[modelId] ?? { input: 0.3, output: 2.5 };
  return ((inputTokens * p.input + outputTokens * p.output) / 1e6) * USD_TO_INR;
}

function primary(): LanguageModelV4 | null {
  const key = process.env.GOOGLE_GENERATIVE_AI_API_KEY;
  return key ? createGoogleGenerativeAI({ apiKey: key })(PRIMARY_MODEL) : null;
}

function fallback(): LanguageModelV4 | null {
  const key = process.env.GROQ_API_KEY;
  return key ? createGroq({ apiKey: key })(FALLBACK_MODEL) : null;
}

/** Wrap two models so a failed call on the first transparently retries on the second. */
export function withFallback(first: LanguageModelV4, second: LanguageModelV4): LanguageModelV4 {
  const attempt = async <T>(fn: (m: LanguageModelV4) => PromiseLike<T>): Promise<T> => {
    try {
      return await fn(first);
    } catch (e) {
      console.warn(`[genie] ${first.modelId} failed (${(e as Error).message?.slice(0, 120)}); falling back to ${second.modelId}`);
      return await fn(second);
    }
  };
  return {
    specificationVersion: "v4",
    provider: `${first.provider}+fallback`,
    modelId: first.modelId,
    supportedUrls: {},
    doGenerate: (options: LanguageModelV4CallOptions) => attempt((m) => m.doGenerate(options)),
    doStream: (options: LanguageModelV4CallOptions) => attempt((m) => m.doStream(options)),
  };
}

export function genieModel(): LanguageModelV4 {
  const p = primary();
  const f = fallback();
  if (p && f) return withFallback(p, f);
  const one = p ?? f;
  if (!one) throw new DomainError("GENIE_UNAVAILABLE", "Genie is not connected to a language model on this server yet. The Twiggy MCP server and the cart and orders pages still work.");
  return one;
}
