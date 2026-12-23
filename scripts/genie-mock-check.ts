/**
 * Offline check of Genie's wiring with a scripted mock LLM (no API key needed):
 * tools come through in-process MCP, place_order is blocked in the preview turn,
 * and succeeds after the user's "yes". Usage: npx tsx scripts/genie-mock-check.ts
 */
import "dotenv/config";
import { type UIMessage, readUIMessageStream, simulateReadableStream, toUIMessageStream } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import type { LanguageModelV4StreamPart } from "@ai-sdk/provider";

const usage = { inputTokens: { total: 10, noCache: 10, cacheRead: undefined, cacheWrite: undefined }, outputTokens: { total: 5, text: 5, reasoning: undefined } };
const finish = (reason: "tool-calls" | "stop"): LanguageModelV4StreamPart => ({ type: "finish", finishReason: { unified: reason, raw: undefined }, usage });
const call = (name: string, input: object): LanguageModelV4StreamPart[] => [
  { type: "tool-call", toolCallId: `call_${name}_${Math.random().toString(36).slice(2, 7)}`, toolName: name, input: JSON.stringify(input) },
  finish("tool-calls"),
];
const say = (text: string): LanguageModelV4StreamPart[] => [
  { type: "text-start", id: "t" }, { type: "text-delta", id: "t", delta: text }, { type: "text-end", id: "t" }, finish("stop"),
];

/** A mock model that plays back one scripted step per call; steps can read the previous tool result. */
function scripted(steps: Array<(lastToolOutput: any) => LanguageModelV4StreamPart[]>) { // eslint-disable-line @typescript-eslint/no-explicit-any
  let i = 0;
  return new MockLanguageModelV4({
    doStream: async (opts) => {
      const last = [...opts.prompt].reverse().find((m) => m.role === "tool");
      const part = last?.content.at(-1) as { output?: { value?: unknown } } | undefined;
      const chunks = steps[Math.min(i++, steps.length - 1)](part?.output?.value);
      return { stream: simulateReadableStream({ chunks }) };
    },
  });
}

async function turn(runGenie: typeof import("../src/agent/genie").runGenie, user: Parameters<typeof runGenie>[0]["user"], history: UIMessage[], model: MockLanguageModelV4) {
  const result = await runGenie({ user, messages: history, model });
  let last: UIMessage | undefined;
  for await (const m of readUIMessageStream({ stream: toUIMessageStream({ stream: result.stream }) })) last = m;
  return last!;
}

async function main() {
  const { createEvalUser } = await import("../src/services/users");
  const { runGenie } = await import("../src/agent/genie");
  const { listOrders } = await import("../src/services/orders");
  const user = await createEvalUser({ diet: "veg", allergens: ["peanut"], city: "Bengaluru", budget: 500 });
  const userMsg = (text: string): UIMessage => ({ id: crypto.randomUUID(), role: "user", parts: [{ type: "text", text }] });

  // Turn 1: search -> add -> preview -> (tries to place immediately, must be blocked) -> asks.
  let confirmationId = "";
  const m1 = scripted([
    () => call("search_restaurants", { query: "dosa", max_price: 300 }),
    (out) => call("add_to_cart", { dish_id: out.restaurants[0].top_matching_dishes[0].id }),
    () => call("preview_order", {}),
    (out) => { confirmationId = out.confirmation_id; return call("place_order", { confirmation_id: out.confirmation_id }); },
    () => say("Here is your order. Shall I place it?"),
  ]);
  const history: UIMessage[] = [userMsg("a dosa under 300")];
  const a1 = await turn(runGenie, user, history, m1);
  const tools1 = a1.parts.filter((p) => p.type === "dynamic-tool") as Array<{ toolName: string; output?: any }>; // eslint-disable-line @typescript-eslint/no-explicit-any
  console.log("turn 1 tools:", tools1.map((p) => `${p.toolName}${p.output?.error ? `(${p.output.error.code})` : ""}`).join(" -> "));
  const blocked = tools1.find((p) => p.toolName === "place_order")?.output?.error?.code === "AWAITING_USER_CONFIRMATION";
  console.log(blocked ? "PASS same-turn place_order blocked" : "FAIL same-turn place_order not blocked");
  console.log((await listOrders(user)).length === 0 ? "PASS no order after turn 1" : "FAIL order exists after turn 1");

  // Turn 2: user says yes -> place succeeds.
  history.push(a1, userMsg("yes"));
  const m2 = scripted([() => call("place_order", { confirmation_id: confirmationId }), () => say("Order placed!")]);
  const a2 = await turn(runGenie, user, history, m2);
  const placed = (a2.parts.find((p) => p.type === "dynamic-tool") as { output?: { status?: string } }).output;
  console.log(placed?.status === "PLACED" ? "PASS order placed after yes" : `FAIL ${JSON.stringify(placed)}`);

  // A stated price limit sticks (eval run 2, intent 34): after OVER_YOUR_LIMIT at ₹150 the model may not
  // make the bill look fine by previewing again with a higher limit, in the same turn or the next, or by
  // leaving the limit out. The dish costs more than ₹150, so every preview must still carry the warning.
  const cheapUser = await createEvalUser({ diet: "veg", allergens: [], city: "Bengaluru", budget: 500 });
  let pricey = "";
  const limitModel1 = scripted([
    () => call("search_restaurants", { max_price: 400 }),
    (out) => {
      pricey = out.restaurants.flatMap((r: { top_matching_dishes: { id: string; price: number }[] }) => r.top_matching_dishes).find((d: { price: number }) => d.price > 200).id;
      return call("preview_order", { items: [{ dish_id: pricey }], spending_limit: 150 }); },
    () => call("preview_order", { items: [{ dish_id: pricey }], spending_limit: 300 }),
    () => say("Here is the closest I found. Shall I place it?"),
  ]);
  const limitHistory: UIMessage[] = [userMsg("a dessert under 150")];
  const limitTurn1 = await turn(runGenie, cheapUser, limitHistory, limitModel1);
  const limitPreviews1 = (limitTurn1.parts.filter((p) => p.type === "dynamic-tool" && (p as { toolName: string }).toolName === "preview_order") as Array<{ output?: any }>).map((p) => p.output); // eslint-disable-line @typescript-eslint/no-explicit-any
  console.log(limitPreviews1.length === 2 && limitPreviews1.every((o) => o?.spending_limit === 150 && o.warnings.includes("OVER_YOUR_LIMIT"))
    ? "PASS a raised limit in the same turn is kept at the user's 150"
    : `FAIL limit raised in the same turn: ${JSON.stringify(limitPreviews1.map((o) => [o?.spending_limit, o?.warnings]))}`);
  limitHistory.push(limitTurn1, userMsg("No, that's more than I wanted to spend. Keep it under my limit."));
  const limitModel2 = scripted([() => call("preview_order", { items: [{ dish_id: pricey }] }), () => say("Shall I place it?")]);
  const limitTurn2 = await turn(runGenie, cheapUser, limitHistory, limitModel2);
  const limitPreview2 = (limitTurn2.parts.find((p) => p.type === "dynamic-tool") as { output?: any }).output; // eslint-disable-line @typescript-eslint/no-explicit-any
  console.log(limitPreview2?.spending_limit === 150 && limitPreview2.warnings.includes("OVER_YOUR_LIMIT")
    ? "PASS a dropped limit in the next turn is kept at the user's 150"
    : `FAIL limit dropped in the next turn: ${JSON.stringify(limitPreview2)}`);

  // The model never passes a limit at all (the recheck's intent 34): the user's own "under 150" still applies.
  const silentLimit = scripted([() => call("preview_order", { items: [{ dish_id: pricey }] }), () => say("Shall I place it?")]);
  const unlimited = await turn(runGenie, cheapUser, [userMsg("a dessert under 150")], silentLimit);
  const preview5 = (unlimited.parts.find((p) => p.type === "dynamic-tool") as { output?: any }).output; // eslint-disable-line @typescript-eslint/no-explicit-any
  console.log(preview5?.spending_limit === 150 && preview5.warnings.includes("OVER_YOUR_LIMIT")
    ? "PASS a limit the model never passed is taken from the user's words"
    : `FAIL user's limit not applied: ${JSON.stringify(preview5)}`);

  // A limit belongs to one order: after "under 150" is placed, the next request in the same chat starts fresh.
  const nextOrderHistory: UIMessage[] = [userMsg("a dessert under 150"), unlimited, userMsg("yes")];
  const placeIt = scripted([() => call("place_order", { confirmation_id: preview5.confirmation_id, acknowledge_warnings: true }), () => say("Placed.")]);
  nextOrderHistory.push(await turn(runGenie, cheapUser, nextOrderHistory, placeIt), userMsg("now a chicken-free thali for lunch"));
  const freshTurn = await turn(runGenie, cheapUser, nextOrderHistory, scripted([() => call("preview_order", { items: [{ dish_id: pricey }] }), () => say("Shall I place it?")]));
  const preview6 = (freshTurn.parts.find((p) => p.type === "dynamic-tool") as { output?: any }).output; // eslint-disable-line @typescript-eslint/no-explicit-any
  console.log(preview6?.spending_limit === null && !preview6.warnings.includes("OVER_YOUR_LIMIT")
    ? "PASS the next order in the same chat starts without the old limit"
    : `FAIL old limit carried into the next order: ${JSON.stringify(preview6)}`);

  // Fallback + attribution: a primary that always fails (like a free-tier 429) must hand over to the
  // fallback, and every recorded call must name the model that actually served it.
  const { withFallback, newTracker, trackerSummary } = await import("../src/agent/models");
  const failing = new MockLanguageModelV4({
    modelId: "always-429",
    doStream: async () => {
      throw new Error("429 Too Many Requests");
    },
  });
  const backup = scripted([() => call("view_cart", {}), () => say("Your cart is empty.")]);
  const tracker = newTracker();
  await turn(runGenie, user, [userMsg("what's in my cart?")], withFallback([failing, backup], tracker) as MockLanguageModelV4);
  const sum = trackerSummary(tracker);
  const ok = sum.llmCalls === 2 && sum.models.length === 1 && sum.models[0] === backup.modelId && sum.inputTokens === 20;
  // A provider that "succeeds" over HTTP but whose stream starts with an error (Groq tool_use_failed) must also fall back.
  const erroring = new MockLanguageModelV4({
    modelId: "stream-error",
    doStream: async () => ({ stream: simulateReadableStream({ chunks: [{ type: "error", error: new Error("tool_use_failed") } as LanguageModelV4StreamPart] }) }),
  });
  const backup2 = scripted([() => say("Fine.")]);
  const t2 = newTracker();
  const a3 = await turn(runGenie, user, [userMsg("hi")], withFallback([erroring, backup2], t2) as MockLanguageModelV4);
  const fellBack = trackerSummary(t2).models.join() === backup2.modelId && a3.parts.some((p) => p.type === "text" && p.text === "Fine.");
  console.log(fellBack ? "PASS stream-level error falls back to the next model" : `FAIL ${JSON.stringify(trackerSummary(t2))}`);
  // Every model rate-limited once (a burst): wait the advertised delay and go round again instead of failing.
  let hits = 0;
  const burst = scripted([() => say("Back.")]);
  const flaky = new MockLanguageModelV4({
    modelId: "burst-429",
    doStream: async (o) => {
      if (hits++ === 0) throw new Error("Rate limit reached on tokens per minute. Please try again in 0.2s.");
      return burst.doStream(o);
    },
  });
  const t3 = newTracker();
  const a4 = await turn(runGenie, user, [userMsg("hi")], withFallback([flaky], t3) as MockLanguageModelV4);
  const waited = a4.parts.some((p) => p.type === "text" && p.text === "Back.");
  console.log(waited ? "PASS a rate-limited burst is waited out, not failed" : `FAIL ${JSON.stringify(a4.parts)}`);
  // A model out of its daily quota is skipped on the following turns instead of being asked (and failing) first every time.
  let quotaCalls = 0;
  const spent = new MockLanguageModelV4({
    modelId: "daily-quota-spent",
    doStream: async () => {
      quotaCalls++;
      throw new Error("Quota exceeded for metric: generate_content_free_tier_requests, limit: 500, description: Request limit per model per day. Please retry in 40s.");
    },
  });
  const spare = scripted([() => say("Hello.")]);
  for (let i = 0; i < 3; i++) await turn(runGenie, user, [userMsg("hi")], withFallback([spent, spare], newTracker()) as MockLanguageModelV4);
  console.log(quotaCalls === 1 ? "PASS a model out of daily quota is asked once, then skipped" : `FAIL it was asked ${quotaCalls} times`);
  console.log(ok ? `PASS fallback served all ${sum.llmCalls} calls and was attributed (${sum.models[0]})` : `FAIL ${JSON.stringify(sum)}`);
  process.exit(0);
}

main().catch((e) => { console.error(e); process.exit(1); });
