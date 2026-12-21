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

  return (
    <div className="min-h-screen">
      <AppHeader profile={profile} />
      <main className="mx-auto max-w-3xl px-4 py-8">
        <h1 className="font-display text-3xl text-kokum">Your orders</h1>
        {!orders ? (
          <p className="mt-6 text-ink-soft">Loading…</p>
        ) : orders.length === 0 ? (
          <p className="mt-6 text-ink-soft">
            No orders yet.{" "}
            <Link href="/genie" className="font-semibold text-kokum">
              Ask Genie for something
            </Link>
          </p>
        ) : (
          <ul className="mt-6 space-y-4">
            {orders.map((o) => (
              <li key={o.order_id}>
                {["DELIVERED", "CANCELLED"].includes(o.status) ? (
                  <div className="rounded-lg border border-steel bg-white p-4">
                    <div className="flex justify-between gap-3">
                      <p className="font-semibold">{o.restaurant_name}</p>
                      <p className={o.status === "CANCELLED" ? "text-chilli" : "text-pudina"}>{o.status === "CANCELLED" ? "Cancelled" : "Delivered"}</p>
                    </div>
                    <p className="mt-1 text-sm text-ink-soft">
                      {o.items.map((i) => `${i.quantity} × ${i.name}`).join(", ")}. {rupees(o.total)},{" "}
                      {new Date(o.placed_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}
                    </p>
                  </div>
                ) : (
                  <OrderTracker orderId={o.order_id} initial={o} />
                )}
              </li>
            ))}
          </ul>
        )}
      </main>
    </div>
  );
}
