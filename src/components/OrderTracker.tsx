"use client";

import { useEffect, useState } from "react";
import { type Order, api, rupees } from "@/lib/client/api";

const STEPS: { status: Order["status"]; label: string }[] = [
  { status: "PLACED", label: "Placed" },
  { status: "ACCEPTED", label: "Accepted" },
  { status: "PREPARING", label: "Preparing" },
  { status: "OUT_FOR_DELIVERY", label: "On the way" },
  { status: "DELIVERED", label: "Delivered" },
];

/** Live order status pushed over Server-Sent Events from /api/orders/:id/stream. */
export function OrderTracker({ orderId, initial }: { orderId: string; initial?: Order }) {
  const [order, setOrder] = useState<Order | undefined>(initial);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const es = new EventSource(`/api/orders/${orderId}/stream`);
    es.addEventListener("status", (e) => setOrder(JSON.parse((e as MessageEvent).data)));
    es.addEventListener("done", () => es.close());
    return () => es.close();
  }, [orderId]);

  async function cancel() {
    setError(null);
    try {
      setOrder(await api<Order>(`/api/orders/${orderId}/cancel`, { method: "POST" }));
    } catch (e) {
      setError((e as { message: string }).message);
    }
  }

  if (!order) return <p className="text-sm text-ink-soft">Connecting to your order…</p>;
  const reached = STEPS.findIndex((s) => s.status === order.status);
  const cancelled = order.status === "CANCELLED";

  return (
    <div className="rounded-lg border border-steel bg-white p-4" aria-live="polite">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="font-semibold">
          {order.restaurant_name ?? "Your order"} <span className="font-normal text-ink-soft">{rupees(order.total)}</span>
        </p>
        <p className="text-xs text-ink-soft">#{order.order_id.slice(4, 12)}</p>
      </div>
      {cancelled ? (
        <p className="mt-3 text-sm font-medium text-chilli">Cancelled</p>
      ) : (
        <ol className="mt-3 grid grid-cols-5 gap-1">
          {STEPS.map((s, i) => (
            <li key={s.status} className="text-center">
              <div className={`h-1.5 rounded-full ${i <= reached ? "bg-pudina" : "bg-steel"}`} />
              <span className={`mt-1 block text-[11px] ${i === reached ? "font-semibold text-ink" : "text-ink-soft"}`}>{s.label}</span>
            </li>
          ))}
        </ol>
      )}
      {!cancelled && order.status !== "DELIVERED" && order.estimated_delivery_at && (
        <p className="mt-2 text-xs text-ink-soft">
          Expected by {new Date(order.estimated_delivery_at).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })} (demo clock runs 10× faster)
        </p>
      )}
      {order.can_cancel && (
        <button onClick={cancel} className="mt-3 text-sm font-medium text-chilli underline-offset-2 hover:underline">
          Cancel order
        </button>
      )}
      {error && <p role="alert" className="mt-2 text-xs text-chilli">{error}</p>}
    </div>
  );
}
