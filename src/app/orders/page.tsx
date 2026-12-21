"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AppHeader } from "@/components/AppHeader";
import { OrderTracker } from "@/components/OrderTracker";
import { useProfile } from "@/components/useProfile";
import { type Order, api, rupees } from "@/lib/client/api";

export default function OrdersPage() {
  const { profile } = useProfile();
  const [orders, setOrders] = useState<Order[] | null>(null);

  useEffect(() => {
    if (profile) void api<{ orders: Order[] }>("/api/orders").then((r) => setOrders(r.orders));
  }, [profile]);

  const active = orders?.filter((o) => !DONE.includes(o.status)) ?? [];
  const past = orders?.filter((o) => DONE.includes(o.status)) ?? [];

  return (
    <div className="min-h-screen">
      <AppHeader profile={profile} />
      <main className="mx-auto max-w-4xl px-4 py-10">
        <h1 className="font-display text-4xl text-kokum">Your orders</h1>
        {!orders ? (
          <p className="font-print mt-6 text-ink-soft">Fetching your orders…</p>
        ) : orders.length === 0 ? (
          <div className="bill mt-8 max-w-md px-6 py-6">
            <p className="font-semibold">Nothing ordered yet</p>
            <p className="mt-1 text-ink-soft">Orders you place with Genie, or from your own AI assistant, show up here with live tracking.</p>
            <Link href="/genie" className="mt-4 inline-block rounded-xl bg-kokum px-5 py-2.5 font-semibold text-white hover:bg-kokum-dark">
              Ask Genie
            </Link>
          </div>
        ) : (
          <>
            {active.length > 0 && (
              <section className="mt-8" aria-labelledby="active-h">
                <h2 id="active-h" className="text-lg font-semibold">On their way</h2>
                <ul className="mt-3 grid gap-4 sm:grid-cols-2">
                  {active.map((o) => (
                    <li key={o.order_id}>
                      <OrderTracker orderId={o.order_id} initial={o} />
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {past.length > 0 && (
              <section className="mt-10" aria-labelledby="past-h">
                <h2 id="past-h" className="text-lg font-semibold">Earlier</h2>
                <ul className="mt-5 grid gap-x-5 gap-y-8 sm:grid-cols-2">
                  {past.map((o) => (
                    <li key={o.order_id} className="bill px-5 pt-4 pb-5">
                      <div className="flex items-baseline justify-between gap-3">
                        <p className="font-display text-lg leading-tight text-kokum">{o.restaurant_name}</p>
                        <p className={`font-print shrink-0 text-sm font-semibold ${o.status === "CANCELLED" ? "text-chilli" : "text-pudina"}`}>
                          {o.status === "CANCELLED" ? "Cancelled" : "Delivered"}
                        </p>
                      </div>
                      <p className="font-print text-xs text-ink-soft">{new Date(o.placed_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}</p>
                      <ul className="font-print mt-3 space-y-1 text-sm">
                        {o.items.map((i) => (
                          <li key={i.dish_id} className="flex items-baseline gap-2">
                            <span className="text-ink-soft">{i.quantity}×</span>
                            <span>{i.name}</span>
                            <span className="leader" aria-hidden />
                            <span>{rupees(i.unit_price * i.quantity)}</span>
                          </li>
                        ))}
                      </ul>
                      <p className="font-print mt-3 flex justify-between border-t border-dashed border-ink pt-2 font-semibold">
                        <span>Total</span>
                        <span>{rupees(o.total)}</span>
                      </p>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </>
        )}
      </main>
    </div>
  );
}

const DONE: Order["status"][] = ["DELIVERED", "CANCELLED"];
