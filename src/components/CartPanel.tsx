"use client";

import { useEffect, useState } from "react";
import { type Cart, api, rupees } from "@/lib/client/api";
import { DietMark } from "./DietMark";

/** The live cart, printed as a bill. Refreshes whenever `version` changes (after each Genie tool call). */
export function CartPanel({ version, onChanged }: { version: number; onChanged?: () => void }) {
  const [cart, setCart] = useState<Cart | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    api<Cart>("/api/cart")
      .then((c) => live && setCart(c))
      .catch((e) => live && setError(e.message));
    return () => {
      live = false;
    };
  }, [version]);

  async function setQty(dishId: string, quantity: number) {
    setError(null);
    try {
      setCart(await api<Cart>(`/api/cart/items/${dishId}`, { method: "PATCH", json: { quantity } }));
      onChanged?.();
    } catch (e) {
      setError((e as { message: string }).message);
    }
  }

  return (
    <section aria-label="Your cart" className="bill rounded-sm px-5 py-6 shadow-[0_1px_0_#d5dadd]">
      <h2 className="font-display text-xl text-kokum">Your bill</h2>
      {!cart ? (
        <p className="mt-3 text-sm text-ink-soft">Loading cart…</p>
      ) : cart.items.length === 0 ? (
        <p className="mt-3 text-sm text-ink-soft">Nothing here yet. Tell Genie what you feel like eating.</p>
      ) : (
        <>
          <p className="mt-1 text-sm text-ink-soft">
            {cart.restaurant?.name}
            {cart.eta_minutes !== null && `, arrives in about ${cart.eta_minutes} min`}
          </p>
          <ul className="mt-4 divide-y divide-dashed divide-steel-dark">
            {cart.items.map((i) => (
              <li key={i.dish_id} className="py-2.5">
                <div className="flex items-start gap-2">
                  <DietMark type={i.veg_type} className="mt-1" />
                  <span className="flex-1 text-sm leading-snug">{i.name}</span>
                  <span className="text-sm font-semibold">{rupees(i.line_total)}</span>
                </div>
                <div className="mt-1.5 flex items-center gap-2 pl-5.5 text-xs text-ink-soft">
                  <button aria-label={`One less ${i.name}`} onClick={() => setQty(i.dish_id, i.quantity - 1)} className="h-6 w-6 rounded border border-steel-dark bg-white hover:border-kokum">
                    −
                  </button>
                  <span className="w-5 text-center text-ink">{i.quantity}</span>
                  <button aria-label={`One more ${i.name}`} onClick={() => setQty(i.dish_id, i.quantity + 1)} className="h-6 w-6 rounded border border-steel-dark bg-white hover:border-kokum">
                    +
                  </button>
                  <span>× {rupees(i.unit_price)}</span>
                </div>
                {i.problems.length > 0 && <p className="mt-1 text-xs text-chilli">{i.problems.join(" ")}</p>}
              </li>
            ))}
          </ul>
          <div className="mt-3 flex items-baseline justify-between border-t-2 border-ink pt-3">
            <span className="font-semibold">Total</span>
            <span className="text-2xl font-bold">{rupees(cart.total)}</span>
          </div>
          {cart.warnings.includes("HIGH_VALUE") && (
            <p className="mt-2 rounded bg-haldi-soft px-2 py-1.5 text-xs">Above ₹2,000: Genie will ask you to confirm twice.</p>
          )}
          {cart.warnings.includes("OVER_BUDGET") && (
            <p className="mt-2 rounded bg-haldi-soft px-2 py-1.5 text-xs">Over your {rupees(cart.budget)} budget: Genie will check with you first.</p>
          )}
        </>
      )}
      {error && <p role="alert" className="mt-3 text-xs text-chilli">{error}</p>}
    </section>
  );
}
