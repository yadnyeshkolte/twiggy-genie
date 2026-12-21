/**
 * Order-status simulator. Status is a pure function of (placed_at, prep, travel, now), so it needs
 * no cron job or background worker and works on serverless. Only cancellation is stored.
 *
 * Simulated minutes run SIM_SPEED times faster than real time (default 10x) so a demo order
 * goes from PLACED to DELIVERED in a few real minutes.
 */
export const ORDER_STATUSES = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number] | "CANCELLED";

export const SIM_SPEED = Number(process.env.SIM_SPEED ?? 10);
/** Orders can be cancelled until the rider has picked them up. */
export const CANCELLABLE: OrderStatus[] = ["PLACED", "ACCEPTED", "PREPARING"];

type Timed = { placedAt: Date; prepMinutes: number; travelMinutes: number; cancelledAt: Date | null };

/** Simulated minutes after placement at which each status begins. */
export function statusSchedule(o: Pick<Timed, "prepMinutes" | "travelMinutes">) {
  return [
    { status: "PLACED" as const, at: 0 },
    { status: "ACCEPTED" as const, at: 1 },
    { status: "PREPARING" as const, at: 2 },
    { status: "OUT_FOR_DELIVERY" as const, at: 2 + o.prepMinutes },
    { status: "DELIVERED" as const, at: 2 + o.prepMinutes + o.travelMinutes },
  ];
}

const realMs = (simMinutes: number) => (simMinutes * 60_000) / SIM_SPEED;

export function orderState(o: Timed, now = new Date()) {
  const schedule = statusSchedule(o);
  const start = o.placedAt.getTime();
  const timeline = schedule.map((s) => ({ status: s.status, at: new Date(start + realMs(s.at)).toISOString() }));
  const deliverBy = new Date(start + realMs(schedule[schedule.length - 1].at));

  if (o.cancelledAt) {
    return { status: "CANCELLED" as OrderStatus, timeline: timeline.filter((t) => new Date(t.at) <= o.cancelledAt!), estimated_delivery_at: null };
  }
  const elapsed = now.getTime() - start;
  const current = [...schedule].reverse().find((s) => elapsed >= realMs(s.at))!;
  return {
    status: current.status as OrderStatus,
    timeline: timeline.filter((t) => new Date(t.at).getTime() <= now.getTime()),
    estimated_delivery_at: deliverBy.toISOString(),
    minutes_remaining_simulated: Math.max(0, Math.ceil((deliverBy.getTime() - now.getTime()) / realMs(1))),
  };
}
