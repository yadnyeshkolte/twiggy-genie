/**
 * Runs one real Genie request on a given model and prints time, tool calls and reply, to pick models when
 * free tiers are overloaded. Usage: npx tsx scripts/model-probe.ts google:gemini-3.5-flash-lite (or groq:<id>)
 */
/* eslint-disable @typescript-eslint/no-explicit-any -- raw stream parts */
import "dotenv/config";
async function main() {
  const { createEvalUser } = await import("../src/services/users");
  const { runGenie } = await import("../src/agent/genie");
  const { createGoogleGenerativeAI } = await import("@ai-sdk/google");
  const { createGroq } = await import("@ai-sdk/groq");
  const [prov, id] = process.argv[2].split(":");
  const model = prov === "google" ? createGoogleGenerativeAI({ apiKey: process.env.GOOGLE_GENERATIVE_AI_API_KEY })(id) : createGroq({ apiKey: process.env.GROQ_API_KEY })(id);
  const user = await createEvalUser({ diet: "veg", allergens: ["peanut"], city: "Bengaluru", budget: 500 });
  const t = Date.now();
  const result = await runGenie({ user, messages: [{ id: "1", role: "user", parts: [{ type: "text", text: "something spicy under 300 that arrives in 30 minutes" }] }] as any, model });
  const tools: string[] = []; let text = ""; let err = "";
  for await (const p of result.stream as any) {
    if (p.type === "tool-result") tools.push(p.toolName + (p.output?.error ? "!" : ""));
    if (p.type === "text-delta") text += p.delta ?? p.text ?? "";
    if (p.type === "error") err = String(p.error?.message ?? p.error).slice(0, 160);
  }
  console.log(`${process.argv[2].padEnd(42)} ${((Date.now() - t) / 1000).toFixed(1)}s tools=${tools.join(",")} text=${JSON.stringify(text.slice(0, 90))} ${err && "ERR " + err}`);
  process.exit(0);
}
main().catch((e) => { console.log(process.argv[2], "THROW", String(e.message).slice(0, 160)); process.exit(1); });
