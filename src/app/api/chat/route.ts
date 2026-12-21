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
      // Without this the client only sees "An error occurred."; log the cause and say something actionable.
      onError: (error) => {
        console.error("[genie] stream failed:", error);
        return genieErrorText(error);
      },
      messageMetadata: ({ part }) => {
        // Usage comes from the tracker, which knows which model (primary or fallback) served each call.
        if (part.type === "finish") return { ...trackerSummary(tracker), latencyMs: Date.now() - started };
      },
    }),
  });
});

/** User-facing text for a failed Genie turn. Rate-limit wording is kept so callers (and the eval) can retry. */
function genieErrorText(error: unknown): string {
  const msg = error instanceof Error ? error.message : String(error);
  if (/quota|rate.?limit|429|exhausted|high demand|overloaded|too many/i.test(msg)) {
    return "Genie's AI models are busy right now (rate limit). Wait a minute and try again.";
  }
  return "Genie hit a problem talking to its AI model. Try again.";
}
