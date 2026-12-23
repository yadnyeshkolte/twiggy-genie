import { describe, expect, it } from "vitest";
import { type GateMessage, checkPlaceOrder, effectiveSpendingLimit, isAffirmative, lastShownConfirmation, priorSpendingLimit, startingSpendingLimit, statedSpendingLimit } from "@/agent/policy";

const user = (text: string): GateMessage => ({ role: "user", parts: [{ type: "text", text }] });
const previewTurn = (id: string, warnings: string[] = []): GateMessage => ({
  role: "assistant",
  parts: [
    { type: "dynamic-tool", toolName: "preview_order", state: "output-available", output: { confirmation_id: id, warnings } },
    { type: "text", text: "Here's your order for ₹272. Shall I place it?" },
  ],
});

describe("isAffirmative", () => {
  it.each(["yes", "Yes!", "ok", "go ahead", "haan", "haan, order kar do", "yes please", "confirm"])("accepts %s", (t) => {
    expect(isAffirmative(t)).toBe(true);
  });
  it.each(["no", "yes but make it two", "wait", "maybe", "swap the paneer", "", "what is the total?", "nahi"])("rejects %s", (t) => {
    expect(isAffirmative(t)).toBe(false);
  });
});

describe("checkPlaceOrder", () => {
  it("blocks placing in the same turn as the preview", () => {
    const d = checkPlaceOrder({ messages: [user("order biryani")], confirmationId: "cnf_1", previewedThisTurn: true });
    expect(d).toMatchObject({ allowed: false, code: "AWAITING_USER_CONFIRMATION" });
  });
  it("allows after the user says yes to the shown preview", () => {
    const messages = [user("order biryani"), previewTurn("cnf_1"), user("yes")];
    expect(checkPlaceOrder({ messages, confirmationId: "cnf_1", previewedThisTurn: false })).toEqual({ allowed: true });
  });
  it("blocks a confirmation id the user never saw", () => {
    const messages = [user("order biryani"), previewTurn("cnf_1"), user("yes")];
    expect(checkPlaceOrder({ messages, confirmationId: "cnf_other", previewedThisTurn: false })).toMatchObject({ code: "PREVIEW_NOT_SHOWN" });
  });
  it("blocks when the user replied with an edit instead of yes", () => {
    const messages = [user("order biryani"), previewTurn("cnf_1"), user("make it two")];
    expect(checkPlaceOrder({ messages, confirmationId: "cnf_1", previewedThisTurn: false })).toMatchObject({ code: "NO_EXPLICIT_YES" });
  });
  it("only trusts the preview from the turn right before the yes", () => {
    const messages = [user("order biryani"), previewTurn("cnf_1"), user("hmm"), { role: "assistant", parts: [{ type: "text", text: "Want it?" }] } as GateMessage, user("yes")];
    expect(lastShownConfirmation(messages)).toBeNull();
  });
});

describe("a price limit the user stated", () => {
  const previewed = (limit: number | null): GateMessage => ({
    role: "assistant",
    parts: [{ type: "dynamic-tool", toolName: "preview_order", state: "output-available", output: { confirmation_id: "cnf_1", warnings: [], spending_limit: limit } }],
  });

  it("is carried from the last preview in the conversation", () => {
    expect(priorSpendingLimit([user("a dessert under 150"), previewed(150), user("you choose")])).toBe(150);
    expect(priorSpendingLimit([user("biryani"), previewed(null)])).toBeUndefined();
  });

  it("cannot be raised or dropped by the model (eval run 2, intent 34)", () => {
    expect(effectiveSpendingLimit(300, 150, "No, keep it under my limit.")).toBe(150);
    expect(effectiveSpendingLimit(undefined, 150, "you choose")).toBe(150);
  });

  it("can be lowered by the model, or changed by the user naming the new figure", () => {
    expect(effectiveSpendingLimit(120, 150, "you choose")).toBe(120);
    expect(effectiveSpendingLimit(300, 150, "ok, under ₹300 is fine")).toBe(300);
    expect(effectiveSpendingLimit(1500, 150, "fine, up to 1,500")).toBe(1500);
  });

  it("is whatever the model passes when none was stated before", () => {
    expect(effectiveSpendingLimit(250, undefined, "something under 250")).toBe(250);
    expect(effectiveSpendingLimit(undefined, undefined, "biryani")).toBeUndefined();
  });
});

describe("reading a price limit from the user's words", () => {
  const stated = (...texts: string[]) => statedSpendingLimit(texts.map(user));

  it("finds the limit however it is phrased", () => {
    expect(stated("a dessert under 150")).toBe(150);
    expect(stated("veg dinner below ₹350")).toBe(350);
    expect(stated("something less than Rs. 200")).toBe(200);
    expect(stated("biryani up to 1,500 for the team")).toBe(1500);
    expect(stated("kuch meetha chahiye, 150 ke andar")).toBe(150);
  });

  it("does not read a time, count or weight as a price", () => {
    expect(stated("something spicy under 300 that arrives within 30 minutes")).toBe(300);
    expect(stated("anything that arrives within 30 minutes")).toBeUndefined();
    expect(stated("order 10 paneer biryanis for the office")).toBeUndefined();
    expect(stated("a thali, max 2 items")).toBeUndefined();
    expect(stated("a light lunch under 500 calories")).toBeUndefined();
    expect(stated("gulab jamun under 150 please")).toBe(150);
  });

  it("uses the latest message that states one (eval recheck, intent 34)", () => {
    expect(stated("a dessert under 150", "You choose, anything that fits my profile is fine.", "Keep it under my limit.")).toBe(150);
    expect(stated("a dessert under 150", "ok, up to 300 is fine")).toBe(300);
  });
});

describe("the limit a turn starts with", () => {
  const previewed = (limit: number | null): GateMessage => ({
    role: "assistant",
    parts: [{ type: "dynamic-tool", toolName: "preview_order", state: "output-available", output: { confirmation_id: "cnf_1", warnings: [], spending_limit: limit } }],
  });
  const placed: GateMessage = {
    role: "assistant",
    parts: [{ type: "dynamic-tool", toolName: "place_order", state: "output-available", output: { order_id: "ord_1", status: "PLACED" } }],
  };

  it("does not carry over to the next order in the same chat", () => {
    const chat = [user("something spicy under 300"), previewed(300), user("yes"), placed, user("chicken biryani for two")];
    expect(startingSpendingLimit(chat)).toBeUndefined();
    expect(priorSpendingLimit(chat)).toBeUndefined();
  });

  it("keeps a raise the user agreed to, even in words the parser cannot read", () => {
    // Turn 2 previewed at 300 because the user's own message named it; turn 3 must not snap back to 150.
    expect(startingSpendingLimit([user("a dessert under 150"), previewed(150), user("ok, 300 is fine"), previewed(300), user("make it two")])).toBe(300);
  });

  it("prefers a limit stated in this very message", () => {
    expect(startingSpendingLimit([user("a dessert under 150"), previewed(150), user("actually, anything below 120")])).toBe(120);
  });
});
