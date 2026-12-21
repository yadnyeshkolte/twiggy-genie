import { type UIMessage, createUIMessageStreamResponse, toUIMessageStream } from "ai";
import { z } from "zod";
import { runGenie } from "@/agent/genie";
import { genieModel, newTracker, trackerSummary } from "@/agent/models";
import { withUser } from "@/lib/api";

const body = z.object({ messages: z.array(z.looseObject({ role: z.enum(["user", "assistant", "system"]) })).min(1).max(60) });

/** Genie chat endpoint (streams UI messages). Works with the session cookie or a Bearer token (used by the eval script). */
export const POST = withUser(async (user, req) => {
  const { messages } = body.parse(await req.json());
  // Never let the client inject system messages.
  const clean = (messages as unknown as UIMessage[]).filter((m) => m.role !== "system");
  const started = Date.now();
  const tracker = newTracker();
  const result = await runGenie({ user, messages: clean, model: genieModel(tracker) });
  return createUIMessageStreamResponse({
    stream: toUIMessageStream({
      stream: result.stream,
      originalMessages: clean,
      messageMetadata: ({ part }) => {
        // Usage comes from the tracker, which knows which model (primary or fallback) served each call.
        if (part.type === "finish") return { ...trackerSummary(tracker), latencyMs: Date.now() - started };
      },
    }),
  });
});
