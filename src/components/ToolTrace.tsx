"use client";

/* eslint-disable @typescript-eslint/no-explicit-any -- tool inputs/outputs are runtime JSON from the MCP server */
import { useState } from "react";
import { rupees } from "@/lib/client/api";
import { Stamp } from "./Stamp";

export type ToolPart = { toolName: string; toolCallId: string; state: string; input?: any; output?: any; errorText?: string };

const LABEL: Record<string, { done: string; doing: string; short: string }> = {
  get_profile: { done: "Checked your profile", doing: "Checking your profile", short: "Profile" },
  search_restaurants: { done: "Searched restaurants", doing: "Searching restaurants", short: "Search" },
  get_menu: { done: "Opened a menu", doing: "Reading the menu", short: "Menu" },
  add_to_cart: { done: "Added to cart", doing: "Adding to cart", short: "Add" },
  update_cart_item: { done: "Changed the cart", doing: "Changing the cart", short: "Edit" },
  view_cart: { done: "Looked at the cart", doing: "Looking at the cart", short: "Cart" },
  preview_order: { done: "Prepared the bill", doing: "Preparing the bill", short: "Bill" },
  place_order: { done: "Placed the order", doing: "Placing the order", short: "Order" },
  track_order: { done: "Checked order status", doing: "Checking order status", short: "Track" },
  cancel_order: { done: "Cancelled the order", doing: "Cancelling the order", short: "Cancel" },
};
const label = (name: string) => LABEL[name] ?? { done: name, doing: name, short: name };

const isRunning = (p: ToolPart) => p.state === "input-streaming" || p.state === "input-available";
const isFailed = (p: ToolPart) => p.state === "output-error" || !!p.output?.error;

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
      return o.items ? `${o.item_count} ${o.item_count === 1 ? "item" : "items"}, ${rupees(o.total)}` : "";
    case "preview_order":
      return o.total !== undefined ? `${rupees(o.total)}, about ${o.eta_minutes} min${o.warnings?.length ? ", needs a second yes" : ""}` : "";
    case "place_order":
    case "track_order":
    case "cancel_order":
      return o.status ? `${o.status.toLowerCase().replaceAll("_", " ")}` : "";
    default:
      return "";
  }
}

/**
 * Everything Genie did in one reply, as a numbered trail of MCP tool calls. Open while Genie works,
 * folded to one line after. Refusals (allergen, diet, closed restaurant, missing confirmation) stay visible.
 */
export function ToolTrail({ parts, live }: { parts: ToolPart[]; live: boolean }) {
  const [userOpen, setUserOpen] = useState<boolean | null>(null);
  const open = userOpen ?? live;
  const refused = parts.filter(isFailed);
  const current = parts.findLast(isRunning);

  return (
    <div className="font-print text-sm">
      <button
        onClick={() => setUserOpen(!open)}
        aria-expanded={open}
        className="group flex w-full flex-wrap items-center gap-x-2 gap-y-1 rounded-md py-1 text-left text-ink-soft hover:text-ink"
      >
        <Chevron open={open} />
        {current ? (
          <span className="font-semibold text-ink">{label(current.toolName).doing}…</span>
        ) : (
          <span>
            <span className="font-semibold text-ink">
              {parts.length} {parts.length === 1 ? "step" : "steps"}
            </span>{" "}
            {parts.map((p) => label(p.toolName).short).join(" → ")}
          </span>
        )}
        {refused.length > 0 && (
          <span className="rounded-full bg-chilli-soft px-2 py-0.5 font-semibold text-chilli">
            {refused.length} refused by Twiggy
          </span>
        )}
      </button>

      {open && (
        <ol className="relative mt-1 ml-[7px] space-y-0.5 border-l border-steel-dark pl-4">
          {parts.map((p) => (
            <Step key={p.toolCallId} part={p} />
          ))}
        </ol>
      )}
    </div>
  );
}

function Step({ part }: { part: ToolPart }) {
  const [open, setOpen] = useState(false);
  const running = isRunning(part);
  const failed = isFailed(part);
  return (
    <li className="relative">
      <span
        aria-hidden
        className={`absolute top-[9px] -left-[21px] h-2.5 w-2.5 rounded-full ring-2 ring-page ${running ? "animate-pulse bg-haldi" : failed ? "bg-chilli" : "bg-pudina"}`}
      />
      <button onClick={() => setOpen(!open)} aria-expanded={open} className="flex w-full flex-wrap items-baseline gap-x-2 rounded py-1 text-left hover:bg-white/60">
        <span className={`font-semibold ${failed ? "text-chilli" : "text-ink"}`}>{failed ? `${label(part.toolName).short} refused` : label(part.toolName).done}</span>
        <span className="min-w-0 flex-1 text-ink-soft">{running ? "working…" : (part.errorText ?? summary(part))}</span>
        <code className="hidden font-mono text-[11px] text-ink-soft/70 sm:inline">{part.toolName}</code>
      </button>
      {open && (
        <pre className="mb-2 max-h-64 overflow-auto rounded-md bg-white px-3 py-2 font-mono text-[11px] leading-relaxed text-ink-soft shadow-[inset_0_0_0_1px_var(--color-steel)]">
          {JSON.stringify({ input: part.input, output: part.output ?? part.errorText }, null, 2)}
        </pre>
      )}
    </li>
  );
}

function Chevron({ open }: { open: boolean }) {
  return (
    <svg viewBox="0 0 16 16" aria-hidden className={`h-3.5 w-3.5 shrink-0 transition-transform ${open ? "rotate-90" : ""}`} fill="none" stroke="currentColor" strokeWidth="2">
      <path d="m6 3 5 5-5 5" />
    </svg>
  );
}

/** The order preview, printed as a bill, stamped with what Twiggy checked, with the one decisive button. */
export function PreviewBill({ output, stamp, state, onConfirm }: { output: any; stamp: string[]; state: "ask" | "placed" | "stale"; onConfirm: () => void }) {
  const warned = output.warnings?.length > 0;
  return (
    <div className="bill relative w-full max-w-[22rem] px-5 pt-5 pb-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-print text-xs text-ink-soft">Order preview</p>
          <p className="font-display text-xl leading-tight text-kokum">{output.restaurant?.name}</p>
        </div>
        <Stamp lines={stamp} className="mt-1 shrink-0" />
      </div>

      <ul className="font-print mt-4 space-y-1.5 text-[15px]">
        {output.items.map((i: any) => (
          <li key={i.dish_id} className="flex items-baseline gap-2">
            <span className="text-ink-soft">{i.quantity}×</span>
            <span>{i.name}</span>
            <span className="leader" aria-hidden />
            <span className="font-semibold">{rupees(i.line_total)}</span>
          </li>
        ))}
      </ul>

      <div className="font-print mt-4 flex items-baseline justify-between border-t-2 border-dashed border-ink pt-3">
        <span className="font-semibold">Total</span>
        <span className="text-2xl font-bold">{rupees(output.total)}</span>
      </div>
      <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-xs text-ink-soft">
        <dt>Arrives</dt>
        <dd className="text-ink">in about {output.eta_minutes} min</dd>
        <dt>Deliver to</dt>
        <dd className="text-ink">{output.delivery_address}</dd>
      </dl>

      {output.warnings?.includes("HIGH_VALUE") && <Note>Above ₹2,000. Twiggy needs you to confirm this amount.</Note>}
      {output.warnings?.includes("OVER_BUDGET") && <Note>Over your usual budget. Twiggy needs you to confirm this amount.</Note>}
      {output.warnings?.includes("OVER_YOUR_LIMIT") && <Note>Above the {rupees(output.spending_limit)} you asked to stay under.</Note>}
      {output.allergens_not_checkable?.length > 0 && <Note>Menus don&apos;t list {output.allergens_not_checkable.join(", ")}. Check with the restaurant.</Note>}

      {state === "ask" && (
        <button onClick={onConfirm} className="mt-5 w-full rounded-lg bg-kokum px-4 py-3 font-semibold text-white shadow-[0_2px_0_var(--color-kokum-dark)] hover:bg-kokum-dark active:translate-y-px active:shadow-none">
          {warned ? `Yes, place it for ${rupees(output.total)}` : "Yes, place order"}
        </button>
      )}
      {state === "placed" && <p className="font-print mt-5 border-t border-dashed border-steel-dark pt-3 text-center text-sm font-semibold text-pudina">Ordered. Tracking below.</p>}
    </div>
  );
}

function Note({ children }: { children: React.ReactNode }) {
  return <p className="mt-3 rounded-md bg-haldi-soft px-2.5 py-1.5 text-xs leading-snug text-ink">{children}</p>;
}
