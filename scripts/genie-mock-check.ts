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
  process.exit(0);
}

main().catch((e) => { console.error(e); process.exit(1); });
