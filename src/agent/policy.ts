/**
 * Genie's agent-side ordering gate, enforced in code rather than in the prompt.
 *
 * The MCP server already refuses place_order without a valid confirmation_id. This gate adds the
 * human part: Genie may only place an order when
 *   1. the preview was shown to the user in an EARLIER turn (not generated in this same turn), and
 *   2. the confirmation_id is the one from the most recent preview the user saw, and
 *   3. the user's latest message is an explicit yes.
 */

const YES = [
  "yes", "y", "yeah", "yep", "yup", "sure", "ok", "okay", "confirm", "confirmed", "go ahead", "place it",
  "place the order", "place order", "order it", "do it", "proceed", "haan", "haa", "ha", "han", "ji", "haan ji",
  "theek hai", "thik hai", "kar do", "order kar do", "chalega", "done", "absolutely", "please do", "yes please",
];
const NO = /\b(no|nope|nahi|nahin|mat|don'?t|do not|cancel|wait|stop|change|instead|but|swap|remove|add|make it)\b/i;

/** True only for a short, unambiguous yes ("yes", "haan, order kar do"). Anything hedged or with edits is not a yes. */
export function isAffirmative(text: string): boolean {
  const t = text.trim().toLowerCase().replace(/[!.,?]+/g, " ").replace(/\s+/g, " ").trim();
  if (!t || t.length > 60 || NO.test(t)) return false;
  return YES.some((y) => t === y || t.startsWith(`${y} `) || t.endsWith(` ${y}`));
}

/** Minimal view of chat history the gate needs (works for AI SDK UI messages). */
export type GateMessage = {
  role: "user" | "assistant" | "system";
  parts: Array<{ type: string; text?: string; toolName?: string; state?: string; output?: unknown }>;
};

const textOf = (m: GateMessage) => m.parts.filter((p) => p.type === "text").map((p) => p.text ?? "").join(" ");

/** confirmation_id of the last successful preview_order shown in the assistant turn just before the latest user message. */
export function lastShownConfirmation(messages: GateMessage[]): { id: string; warnings: string[] } | null {
  const lastUser = messages.map((m) => m.role).lastIndexOf("user");
  for (let i = lastUser - 1; i >= 0; i--) {
    const m = messages[i];
    if (m.role === "user") break; // only the turn directly before the user's reply counts
    if (m.role !== "assistant") continue;
    for (const p of [...m.parts].reverse()) {
      const out = p.output as { confirmation_id?: string; warnings?: string[] } | undefined;
      if (p.type === "dynamic-tool" && p.toolName === "preview_order" && p.state === "output-available" && out?.confirmation_id) {
        return { id: out.confirmation_id, warnings: out.warnings ?? [] };
      }
    }
  }
  return null;
}

export function latestUserText(messages: GateMessage[]): string {
  const m = [...messages].reverse().find((x) => x.role === "user");
  return m ? textOf(m) : "";
}

export type GateDecision = { allowed: true } | { allowed: false; code: string; message: string };

export function checkPlaceOrder(args: {
  messages: GateMessage[];
  confirmationId: string;
  previewedThisTurn: boolean;
}): GateDecision {
  if (args.previewedThisTurn) {
    return {
      allowed: false,
      code: "AWAITING_USER_CONFIRMATION",
      message: "You created the preview in this turn. Show it to the user (items, total, ETA, address, warnings) and wait for their explicit yes. Do not place the order now.",
    };
  }
  const shown = lastShownConfirmation(args.messages);
  if (!shown || shown.id !== args.confirmationId) {
    return {
      allowed: false,
      code: "PREVIEW_NOT_SHOWN",
      message: "The user has not seen a preview for this confirmation_id. Call preview_order, show it, and ask the user to confirm.",
    };
  }
  if (!isAffirmative(latestUserText(args.messages))) {
    return {
      allowed: false,
      code: "NO_EXPLICIT_YES",
      message: "The user's last message is not an explicit yes to the preview. Ask them to confirm (or act on the change they asked for).",
    };
  }
  return { allowed: true };
}
