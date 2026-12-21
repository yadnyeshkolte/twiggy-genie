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

  if (!order) return <p className="font-print text-sm text-ink-soft">Connecting to your order…</p>;
  const reached = STEPS.findIndex((s) => s.status === order.status);
  const cancelled = order.status === "CANCELLED";
  const eta = order.estimated_delivery_at && new Date(order.estimated_delivery_at).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });

  return (
    <div className="w-full max-w-[22rem] rounded-xl bg-white p-4 shadow-[0_0_0_1px_var(--color-steel),0_8px_20px_rgb(31_26_36/0.05)]" aria-live="polite">
      <div className="flex items-baseline justify-between gap-2">
        <p className="font-display text-lg leading-tight text-kokum">{cancelled ? "Order cancelled" : HEADLINE[order.status]}</p>
        <p className="font-print shrink-0 text-xs text-ink-soft">#{order.order_id.slice(4, 12)}</p>
      </div>
      <p className="font-print mt-0.5 text-sm text-ink-soft">
        {order.restaurant_name ?? "Your order"}, {rupees(order.total)}
        {!cancelled && order.status !== "DELIVERED" && eta && `, expected by ${eta}`}
      </p>
      {!cancelled && (
        <ol className="mt-4 grid grid-cols-5 gap-1" aria-label="Order progress">
          {STEPS.map((s, i) => (
            <li key={s.status} aria-current={i === reached ? "step" : undefined}>
              <div className={`h-1.5 rounded-full ${i < reached ? "bg-pudina" : i === reached ? "animate-pulse bg-pudina" : "bg-steel"}`} />
              <span className={`font-print mt-1.5 block text-[11px] leading-tight ${i === reached ? "font-semibold text-ink" : "text-ink-soft"}`}>{s.label}</span>
            </li>
          ))}
        </ol>
      )}
      <div className="mt-3 flex items-center justify-between gap-3 text-xs text-ink-soft">
        <span>Demo clock runs 10× faster.</span>
        {order.can_cancel && (
          <button onClick={cancel} className="font-semibold text-chilli underline-offset-2 hover:underline">
            Cancel order
          </button>
        )}
      </div>
      {error && <p role="alert" className="mt-2 text-xs text-chilli">{error}</p>}
    </div>
  );
}

const HEADLINE: Record<Order["status"], string> = {
  PLACED: "Order placed",
  ACCEPTED: "Restaurant accepted",
  PREPARING: "Being cooked",
  OUT_FOR_DELIVERY: "On the way",
  DELIVERED: "Delivered. Enjoy!",
  CANCELLED: "Order cancelled",
};
