/**
 * Two real turns with Genie on the configured LLM (needs keys in .env): a request, then "yes".
 * Prints the tool trace, reply, model and cost. Usage: npx tsx scripts/genie-live-check.ts "your request"
 */
import "dotenv/config";
import { type UIMessage, readUIMessageStream, toUIMessageStream } from "ai";

async function main() {
  const { createEvalUser } = await import("../src/services/users");
  const { runGenie } = await import("../src/agent/genie");
  const { genieModel, newTracker, trackerSummary } = await import("../src/agent/models");
  const user = await createEvalUser({ diet: "veg", allergens: ["peanut"], city: "Bengaluru", budget: 500 });
  const history: UIMessage[] = [];
  for (const text of [process.argv[2] ?? "something spicy under 300 that arrives in 30 minutes", "yes"]) {
    history.push({ id: crypto.randomUUID(), role: "user", parts: [{ type: "text", text }] });
    const tracker = newTracker();
    const started = Date.now();
    const result = await runGenie({ user, messages: history, model: genieModel(tracker) });
    let msg: UIMessage | undefined;
    const stream = toUIMessageStream({ stream: result.stream, onError: (e) => `ERROR: ${e instanceof Error ? e.message : String(e)}` });
    for await (const m of readUIMessageStream({ stream, onError: (e) => console.log(`  ${e instanceof Error ? e.message : e}`) })) msg = m;
    if (!msg) { console.log(`\n> ${text}\n  (no reply)`); break; }
    history.push(msg);
    console.log(`\n> ${text}`);
    for (const p of msg.parts as any[]) { // eslint-disable-line @typescript-eslint/no-explicit-any
      if (p.type === "dynamic-tool") console.log(`  [${p.toolName}] ${JSON.stringify(p.input)} -> ${p.output?.error?.code ?? p.state}`);
      if (p.type === "text" && p.text.trim()) console.log(`  ${p.text.trim().replace(/\n/g, "\n  ")}`);
    }
    console.log(`  (${((Date.now() - started) / 1000).toFixed(1)}s, ${JSON.stringify(trackerSummary(tracker))})`);
  }
  process.exit(0);
}
main().catch((e) => { console.error(e.message ?? e); process.exit(1); });
