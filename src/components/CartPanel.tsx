"use client";

import { useEffect, useState } from "react";
import { type Cart, api, rupees } from "@/lib/client/api";
import { DietMark } from "./DietMark";
import { Stamp } from "./Stamp";

/** The signed-in user's cart. Refetches whenever `version` changes (after each Genie tool call). */
export function useCart(version: number) {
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
    } catch (e) {
      setError((e as { message: string }).message);
    }
  }
  return { cart, error, setQty };
}

/** The live cart, printed as a bill, with the constraints Twiggy checks it against. */
export function CartPanel({ state, stamp }: { state: ReturnType<typeof useCart>; stamp: string[] }) {
  const { cart, error, setQty } = state;
  const empty = cart && cart.items.length === 0;
  return (
    <section aria-label="Your cart" className="bill px-5 pt-5 pb-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-xl text-kokum">Your bill</h2>
          {cart?.restaurant && (
            <p className="font-print mt-0.5 text-sm text-ink-soft">
              {cart.restaurant.name}
              {cart.eta_minutes !== null && `, about ${cart.eta_minutes} min`}
            </p>
          )}
        </div>
        {!empty && cart && <Stamp lines={stamp} className="shrink-0" />}
      </div>

      {!cart ? (
        <p className="mt-4 text-sm text-ink-soft">Fetching your cart…</p>
      ) : empty ? (
        <div className="mt-4 space-y-3 text-sm text-ink-soft">
          <p>Empty for now. Dishes Genie picks land here, and you can change quantities before you say yes.</p>
          <ul className="font-print space-y-1 border-t border-dashed border-steel-dark pt-3 text-[13px]">
            {stamp.map((s) => (
              <li key={s} className="flex items-center gap-2">
                <Tick /> {s}
              </li>
            ))}
            <li className="flex items-center gap-2">
              <Tick /> Asks before anything over ₹2,000
            </li>
          </ul>
        </div>
      ) : (
        <>
          <ul className="font-print mt-4 divide-y divide-dashed divide-steel-dark">
            {cart.items.map((i) => (
              <li key={i.dish_id} className="py-2.5">
                <div className="flex items-baseline gap-2 text-[15px]">
                  <DietMark type={i.veg_type} className="translate-y-0.5" />
                  <span className="leading-snug">{i.name}</span>
                  <span className="leader" aria-hidden />
                  <span className="font-semibold">{rupees(i.line_total)}</span>
                </div>
                <div className="mt-1.5 flex items-center gap-1.5 pl-5.5 text-xs text-ink-soft">
                  <QtyButton label={`One less ${i.name}`} onClick={() => setQty(i.dish_id, i.quantity - 1)}>
                    −
                  </QtyButton>
                  <span className="w-6 text-center text-sm font-semibold text-ink">{i.quantity}</span>
                  <QtyButton label={`One more ${i.name}`} onClick={() => setQty(i.dish_id, i.quantity + 1)}>
                    +
                  </QtyButton>
                  <span className="ml-1">at {rupees(i.unit_price)}</span>
                </div>
                {i.problems.length > 0 && <p className="mt-1 text-xs text-chilli">{i.problems.join(" ")}</p>}
              </li>
            ))}
          </ul>
          <div className="font-print mt-2 flex items-baseline justify-between border-t-2 border-dashed border-ink pt-3">
            <span className="font-semibold">Total</span>
            <span className="text-3xl font-bold">{rupees(cart.total)}</span>
          </div>
          {cart.warnings.includes("HIGH_VALUE") && <Note>Above ₹2,000, so Genie will ask you to confirm the amount.</Note>}
          {cart.warnings.includes("OVER_BUDGET") && <Note>Over your {rupees(cart.budget)} budget, so Genie will check with you first.</Note>}
        </>
      )}
      {error && <p role="alert" className="mt-3 text-xs text-chilli">{error}</p>}
    </section>
  );
}

function QtyButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button aria-label={label} onClick={onClick} className="grid h-7 w-7 place-items-center rounded-full border border-steel-dark bg-white text-base leading-none text-ink hover:border-kokum hover:text-kokum">
      {children}
    </button>
  );
}

function Note({ children }: { children: React.ReactNode }) {
  return <p className="mt-3 rounded-md bg-haldi-soft px-2.5 py-1.5 text-xs leading-snug text-ink">{children}</p>;
}

function Tick() {
  return (
    <svg viewBox="0 0 16 16" className="h-3.5 w-3.5 shrink-0 text-pudina" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden>
      <path d="m3 8.5 3 3 7-7" />
    </svg>
  );
}
