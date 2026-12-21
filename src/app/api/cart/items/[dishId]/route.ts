import { z } from "zod";
import { readJson, withUser } from "@/lib/api";
import { updateCartItem } from "@/services/cart";

const body = z.object({ quantity: z.number().int().min(0).max(20) });

export const PATCH = withUser(async (user, req, ctx: RouteContext<"/api/cart/items/[dishId]">) => {
  const { dishId } = await ctx.params;
  return updateCartItem(user, dishId, body.parse(await readJson(req)).quantity);
});

export const DELETE = withUser(async (user, _req, ctx: RouteContext<"/api/cart/items/[dishId]">) => {
  const { dishId } = await ctx.params;
  return updateCartItem(user, dishId, 0);
});
