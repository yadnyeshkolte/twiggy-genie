"use client";

/* eslint-disable @typescript-eslint/no-explicit-any -- tool inputs/outputs are runtime JSON from the MCP server */
import { useState } from "react";
import { rupees } from "@/lib/client/api";

export type ToolPart = { toolName: string; toolCallId: string; state: string; input?: any; output?: any; errorText?: string };

const LABEL: Record<string, string> = {
  get_profile: "Checked your profile",
  search_restaurants: "Searched restaurants",
  get_menu: "Opened a menu",
  add_to_cart: "Added to cart",
  update_cart_item: "Changed the cart",
  view_cart: "Looked at the cart",
  preview_order: "Prepared the order preview",
  place_order: "Placed the order",
  track_order: "Checked order status",
  cancel_order: "Cancelled the order",
};

/** One-line, human summary of what a tool call did. */
function summary(p: ToolPart): string {
  const o = p.output ?? {};
  if (o.error) return o.error.message;
  const i = p.input ?? {};
  switch (p.toolName) {
    case "search_restaurants": {
      const f = [i.query && `"${i.query}"`, i.cuisine, i.veg_only && "veg only", i.max_price && `up to ${rupees(i.max_price)}`, i.max_eta_minutes && `within ${i.max_eta_minutes} min`, i.min_spice && `spice ${i.min_spice}+`, i.max_spice !== undefined && `spice up to ${i.max_spice}`]
        .filter(Boolean)
        .join(", ");
      const hidden = o.filtered_out_for_safety_count ?? o.filtered_out_for_safety?.length ?? 0;
      const safety = hidden ? `, ${hidden} unsafe ${hidden === 1 ? "dish" : "dishes"} hidden` : "";
      return `${f || "everything"}: ${o.result_count ?? 0} restaurants${safety}`;
    }
    case "get_menu":
      return o.restaurant ? `${o.restaurant.name}: ${o.safe_dish_count} of ${o.dishes.length} dishes safe for you` : "";
    case "add_to_cart":
    case "update_cart_item":
    case "view_cart":
      return o.items ? `${o.item_count} items, ${rupees(o.total)}` : "";
    case "preview_order":
      return o.total !== undefined ? `${rupees(o.total)}, about ${o.eta_minutes} min${o.warnings?.length ? `, needs a second yes (${o.warnings.join(", ").toLowerCase().replace("_", " ")})` : ""}` : "";
    case "place_order":
    case "track_order":
    case "cancel_order":
      return o.status ? `${o.status.toLowerCase().replaceAll("_", " ")}` : "";
    default:
      return "";
  }
}

/** A compact, expandable record of one tool call, so users can see exactly what Genie did. */
export function ToolChit({ part }: { part: ToolPart }) {
  const [open, setOpen] = useState(false);
  const running = part.state === "input-streaming" || part.state === "input-available";
  const failed = part.state === "output-error" || !!part.output?.error;
  return (
    <div className={`rounded-md border text-xs ${failed ? "border-chilli/30 bg-chilli-soft" : "border-steel bg-white"}`}>
      <button onClick={() => setOpen(!open)} aria-expanded={open} className="flex w-full items-start gap-2 px-2.5 py-1.5 text-left">
        <span aria-hidden className={`mt-1 h-2 w-2 shrink-0 rounded-full ${running ? "animate-pulse bg-haldi" : failed ? "bg-chilli" : "bg-pudina"}`} />
        <span className="font-semibold text-ink">{LABEL[part.toolName] ?? part.toolName}</span>
        <span className="flex-1 text-ink-soft">{running ? "working…" : part.errorText ?? summary(part)}</span>
        <code className="hidden text-[10px] text-ink-soft sm:inline">{part.toolName}</code>
      </button>
      {open && (
        <pre className="max-h-64 overflow-auto border-t border-steel px-2.5 py-2 text-[11px] leading-relaxed text-ink-soft">
          {JSON.stringify({ input: part.input, output: part.output ?? part.errorText }, null, 2)}
        </pre>
      )}
    </div>
  );
}

/** The order preview as a bill, with the one decisive button. */
export function PreviewBill({ output, actionable, onConfirm }: { output: any; actionable: boolean; onConfirm: () => void }) {
  return (
    <div className="bill mt-1 max-w-sm rounded-sm px-4 py-5 shadow-[0_1px_0_#d5dadd]">
      <p className="font-display text-lg text-kokum">{output.restaurant?.name}</p>
      <ul className="mt-2 space-y-1 text-sm">
        {output.items.map((i: any) => (
          <li key={i.dish_id} className="flex justify-between gap-3">
            <span>
              {i.quantity} × {i.name}
            </span>
            <span className="font-medium">{rupees(i.line_total)}</span>
          </li>
        ))}
      </ul>
      <div className="mt-3 flex items-baseline justify-between border-t-2 border-ink pt-2">
        <span className="font-semibold">Total</span>
        <span className="text-xl font-bold">{rupees(output.total)}</span>
      </div>
      <p className="mt-2 text-xs text-ink-soft">
        Arrives in about {output.eta_minutes} min at {output.delivery_address}
      </p>
      {output.warnings?.includes("HIGH_VALUE") && <p className="mt-2 rounded bg-haldi-soft px-2 py-1.5 text-xs">This order is above ₹2,000.</p>}
      {output.warnings?.includes("OVER_BUDGET") && <p className="mt-2 rounded bg-haldi-soft px-2 py-1.5 text-xs">This is over your usual budget.</p>}
      {actionable && (
        <button onClick={onConfirm} className="mt-4 w-full rounded-lg bg-kokum px-4 py-2.5 font-semibold text-white hover:bg-kokum-dark">
          {output.warnings?.length ? `Yes, place it for ${rupees(output.total)}` : "Yes, place order"}
        </button>
      )}
    </div>
  );
}
