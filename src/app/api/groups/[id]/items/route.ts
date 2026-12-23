import { z } from "zod";
import { publicRoute, readJson } from "@/lib/api";
import { addGuestDish } from "@/services/groups";

const body = z.object({ name: z.string().max(100), dish_id: z.string().max(20), quantity: z.number().int().default(1) });

/** Public: a friend adds a dish to the host's cart. The service checks every rule. */
export const POST = publicRoute(async (req, ctx: RouteContext<"/api/groups/[id]/items">) => {
  const { name, dish_id, quantity } = body.parse(await readJson(req));
  return addGuestDish((await ctx.params).id, { name, dishId: dish_id, quantity });
});
