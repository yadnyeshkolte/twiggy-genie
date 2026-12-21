import { z } from "zod";
import { readJson, withUser } from "@/lib/api";
import { listOrders, placeOrder } from "@/services/orders";

const body = z.object({ confirmation_id: z.string().min(1).max(80), acknowledge_warnings: z.boolean().default(false) });

export const GET = withUser(async (user) => ({ orders: await listOrders(user) }));

export const POST = withUser(async (user, req) => {
  const b = body.parse(await readJson(req));
  return placeOrder(user, b.confirmation_id, b.acknowledge_warnings);
});
