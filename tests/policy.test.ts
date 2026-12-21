import { describe, expect, it } from "vitest";
import { type GateMessage, checkPlaceOrder, isAffirmative, lastShownConfirmation } from "@/agent/policy";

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
