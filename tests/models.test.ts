import type { LanguageModelV4StreamPart } from "@ai-sdk/provider";
import { simulateReadableStream } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { afterEach, describe, expect, it } from "vitest";
import { awake, clearRests, msUntilAnyAwake, rateLimitRetryMs, restAfterFailure, withFallback } from "@/agent/models";

// Error texts as the providers actually sent them (trimmed).
const GEMINI_DAILY =
  "You exceeded your current quota, please check your plan and billing details. * Quota exceeded for metric: generativelanguage.googleapis.com/generate_content_free_tier_requests, limit: 500, model: gemini-3.5-flash-lite, description: Request limit per model per day for a project in the free tier. Please retry in 43.2s.";
const GROQ_MINUTE = "Rate limit reached for model `openai/gpt-oss-120b` on tokens per minute (TPM): Limit 8000, Used 7000, Requested 4548. Please try again in 2.5s.";
const OVERLOADED = "This model is currently experiencing high demand. Spikes in demand are usually temporary. Please try again later.";

const m = (modelId: string) => ({ modelId });
const T0 = 1_000_000;

describe("model rests", () => {
  afterEach(clearRests);

  it("a daily quota is not waited out in seconds, whatever 'retry in' says", () => {
    expect(rateLimitRetryMs(new Error(GEMINI_DAILY))).toBeNull();
  });

  it("a per-minute limit is waited out for the advertised delay", () => {
    expect(rateLimitRetryMs(new Error(GROQ_MINUTE))).toBe(2750);
  });

  it("skips a model out of daily quota for the next 15 minutes, then tries it again", () => {
    restAfterFailure("a", new Error(GEMINI_DAILY), T0);
    expect(awake([m("a"), m("b")], T0 + 60_000).map((x) => x.modelId)).toEqual(["b"]);
    expect(awake([m("a"), m("b")], T0 + 15 * 60_000).map((x) => x.modelId)).toEqual(["a", "b"]);
  });

  it("rests a rate-limited model only as long as its retry delay", () => {
    restAfterFailure("a", new Error(GROQ_MINUTE), T0);
    expect(awake([m("a"), m("b")], T0 + 2000).map((x) => x.modelId)).toEqual(["b"]);
    expect(awake([m("a"), m("b")], T0 + 2750).map((x) => x.modelId)).toEqual(["a", "b"]);
  });

  it("rests an overloaded model for 30 seconds", () => {
    restAfterFailure("a", new Error(OVERLOADED), T0);
    expect(awake([m("a"), m("b")], T0 + 29_000).map((x) => x.modelId)).toEqual(["b"]);
  });

  it("does not rest a model for other errors (a bad request will fail the same way anywhere)", () => {
    restAfterFailure("a", new Error("Invalid JSON schema for tool"), T0);
    expect(awake([m("a"), m("b")], T0).map((x) => x.modelId)).toEqual(["a", "b"]);
  });

  it("reports when the first resting model can be tried again", () => {
    expect(msUntilAnyAwake(T0)).toBeNull();
    restAfterFailure("a", new Error(GEMINI_DAILY), T0);
    restAfterFailure("b", new Error(OVERLOADED), T0);
    expect(msUntilAnyAwake(T0 + 10_000)).toBe(20_000);
  });

  it("tries every model when all are resting, rather than failing without asking", () => {
    restAfterFailure("a", new Error(GEMINI_DAILY), T0);
    restAfterFailure("b", new Error(GEMINI_DAILY), T0);
    expect(awake([m("a"), m("b")], T0 + 1000).map((x) => x.modelId)).toEqual(["a", "b"]);
  });
});

describe("a model that goes silent", () => {
  afterEach(clearRests);

  const answer: LanguageModelV4StreamPart[] = [
    { type: "stream-start", warnings: [] },
    { type: "text-start", id: "t" },
    { type: "text-delta", id: "t", delta: "hello" },
    { type: "text-end", id: "t" },
    { type: "finish", finishReason: { unified: "stop", raw: "stop" }, usage: { inputTokens: { total: 1 }, outputTokens: { total: 1 } } } as LanguageModelV4StreamPart,
  ];
  const replies = () => new MockLanguageModelV4({ modelId: "replies", doStream: async () => ({ stream: simulateReadableStream({ chunks: answer }) }) });
  const read = async (stream: ReadableStream<LanguageModelV4StreamPart>) => {
    const parts: LanguageModelV4StreamPart[] = [];
    const reader = stream.getReader();
    for (let r = await reader.read(); !r.done; r = await reader.read()) parts.push(r.value);
    return parts;
  };

  it("is given up on after the first-event deadline, and the next model answers", async () => {
    // Opens the stream, then sends nothing: the eval run 2 intent 4 failure, which held the request for 300 s.
    const mute = new MockLanguageModelV4({ modelId: "mute", doStream: async () => ({ stream: new ReadableStream<LanguageModelV4StreamPart>() }) });
    const tracker = { calls: [] as { model: string; inputTokens: number; outputTokens: number }[] };
    const { stream } = await withFallback([mute, replies()], tracker, 50).doStream({ prompt: [] });
    const parts = await read(stream);
    expect(parts.some((p) => p.type === "text-delta" && p.delta === "hello")).toBe(true);
    expect(tracker.calls.map((c) => c.model)).toEqual(["replies"]);
    expect(awake([m("mute"), m("replies")]).map((x) => x.modelId)).toEqual(["replies"]); // rests like an overloaded model
  });

  it("also covers a request that never gets a response at all", async () => {
    const hung = new MockLanguageModelV4({ modelId: "hung", doStream: () => new Promise(() => {}) });
    const { stream } = await withFallback([hung, replies()], undefined, 50).doStream({ prompt: [] });
    expect((await read(stream)).some((p) => p.type === "text-delta")).toBe(true);
  });
});
