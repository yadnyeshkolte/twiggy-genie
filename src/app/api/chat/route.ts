import { type UIMessage, createUIMessageStreamResponse, toUIMessageStream } from "ai";
import { z } from "zod";
import { runGenie } from "@/agent/genie";
import { PRIMARY_MODEL, estimateCostInr } from "@/agent/models";
import { withUser } from "@/lib/api";

const body = z.object({ messages: z.array(z.looseObject({ role: z.enum(["user", "assistant", "system"]) })).min(1).max(60) });

/** Genie chat endpoint (streams UI messages). Works with the session cookie or a Bearer token (used by the eval script). */
export const POST = withUser(async (user, req) => {
  const { messages } = body.parse(await req.json());
  // Never let the client inject system messages.
  const clean = (messages as unknown as UIMessage[]).filter((m) => m.role !== "system");
  const started = Date.now();
  const result = await runGenie({ user, messages: clean });
  return createUIMessageStreamResponse({
    stream: toUIMessageStream({
      stream: result.stream,
      originalMessages: clean,
      messageMetadata: ({ part }) => {
        if (part.type === "finish") {
          const input = part.totalUsage.inputTokens ?? 0;
          const output = part.totalUsage.outputTokens ?? 0;
          return {
            model: PRIMARY_MODEL,
            inputTokens: input,
            outputTokens: output,
            costInr: estimateCostInr(PRIMARY_MODEL, input, output),
            latencyMs: Date.now() - started,
          };
        }
      },
    }),
  });
});
