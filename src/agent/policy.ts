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

/**
 * Keeping a price limit the user stated. The server checks a bill against preview_order's spending_limit,
 * but the model chooses that number. In eval run 2 (intent 34) it answered OVER_YOUR_LIMIT at ₹150 by
 * previewing again with 300, and in the recheck it never passed the limit at all; both times a ₹272 bill
 * looked fine. So Genie takes the limit from the user's own words, falls back to the last one it applied,
 * and lets the model lower it but not raise or drop it, unless the user's latest message names the new
 * figure. Going over is still possible: the bill then carries OVER_YOUR_LIMIT and needs a second yes.
 * A limit belongs to one order: once an order is placed, the next request starts without one.
 */

/** The messages of the order being built: everything after the last assistant turn that placed an order. */
function sinceLastOrder(messages: GateMessage[]): GateMessage[] {
  for (let i = messages.length - 1; i >= 0; i--) {
    const placed = messages[i].role === "assistant" && messages[i].parts.some((p) =>
      p.type === "dynamic-tool" && p.toolName === "place_order" && (p.output as { status?: string } | undefined)?.status === "PLACED");
    if (placed) return messages.slice(i + 1);
  }
  return messages;
}

// "under 150", "below ₹150", "less than Rs 150", "within 300", "up to 1,500", "max 200", "budget 400",
// and Hinglish "150 ke andar", "150 se kam", "200 tak". An amount followed by a unit of time, distance,
// count or weight ("within 30 minutes", "max 2 items", "under 500 calories") is not a price.
const NOT_MONEY = String.raw`(?![\d,]|\s*(?:(?:min|mins|minutes?|hrs?|hours?|kms?|people|persons|items?|pieces?|pcs|dish(?:es)?|plates?|rotis?|cal|kcal|calories|g|grams?)\b|%))`;
const LIMIT_BEFORE = new RegExp(String.raw`\b(?:under|below|less than|within|up ?to|upto|max(?:imum)?|not more than|no more than|budget(?: of| is)?)\s*(?:₹|rs\.?|inr|rupees)?\s*(\d[\d,]*)` + NOT_MONEY, "gi");
const LIMIT_AFTER = new RegExp(String.raw`(\d[\d,]*)\s*(?:₹|rs\.?|rupees)?\s*(?:ke andar|ke under|se kam|tak)\b`, "gi");

function limitIn(text: string): number | undefined {
  const found = [...text.matchAll(LIMIT_BEFORE), ...text.matchAll(LIMIT_AFTER)].map((m) => Number(m[1].replace(/,/g, ""))).filter((n) => n > 0);
  return found.length ? Math.min(...found) : undefined;
}

/** The price limit in the latest user message of this order that states one ("a dessert under 150" -> 150). */
export function statedSpendingLimit(messages: GateMessage[]): number | undefined {
  for (const m of [...sinceLastOrder(messages)].reverse()) {
    const limit = m.role === "user" ? limitIn(textOf(m)) : undefined;
    if (limit !== undefined) return limit;
  }
  return undefined;
}

/** spending_limit applied by the latest successful preview of this order, if any. */
export function priorSpendingLimit(all: GateMessage[]): number | undefined {
  const messages = sinceLastOrder(all);
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i].role !== "assistant") continue;
    for (const p of [...messages[i].parts].reverse()) {
      const out = p.output as { confirmation_id?: string; spending_limit?: number | null } | undefined;
      if (p.type === "dynamic-tool" && p.toolName === "preview_order" && p.state === "output-available" && out?.confirmation_id) {
        return out.spending_limit ?? undefined;
      }
    }
  }
  return undefined;
}

/**
 * The limit a turn starts with: one the user states in this message, else the one already applied to this
 * order (it may have been raised by a figure the regex cannot read, like "ok, 300 is fine"), else one the
 * user stated earlier in this order.
 */
export function startingSpendingLimit(messages: GateMessage[]): number | undefined {
  return limitIn(latestUserText(messages)) ?? priorSpendingLimit(messages) ?? statedSpendingLimit(messages);
}

/** The limit to send: the model's if it is lower or the user just said it, otherwise the one already in force. */
export function effectiveSpendingLimit(asked: number | undefined, carried: number | undefined, latestUserText: string): number | undefined {
  if (carried === undefined) return asked;
  if (asked !== undefined && asked <= carried) return asked;
  const said = latestUserText.replace(/,/g, "").match(/\d+/g)?.map(Number) ?? [];
  if (asked !== undefined && said.includes(asked)) return asked;
  return carried;
}
