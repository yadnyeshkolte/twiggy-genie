import { appendFileSync } from "node:fs";
const log = (s: string) => appendFileSync("/tmp/claude-1000/s/751166678919/scratchpad/gd.log", s + "\n");
async function main() {
  const { createEvalUser } = await import("../src/services/users");
  const { runGenie } = await import("../src/agent/genie");
  const { genieModel } = await import("../src/agent/models");
  const user = await createEvalUser({ diet: "veg", allergens: ["peanut"], city: "Bengaluru", budget: 500 });
  const result = await runGenie({ user, messages: [{ id: "1", role: "user", parts: [{ type: "text", text: "spicy dosa under 300" }] }] as any, model: genieModel() });
  for await (const p of result.stream as any) {
    if (!["text-delta", "tool-input-delta", "reasoning-delta"].includes(p.type)) log(p.type + " " + JSON.stringify(p.error?.message ?? p.error?.responseBody ?? p.error ?? p.toolName ?? p.finishReason ?? "").slice(0, 1200));
  }
  process.exit(0);
}
main().catch((e) => { log("ERR " + e.message); process.exit(1); });
