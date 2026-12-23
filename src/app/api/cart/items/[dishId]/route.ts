import { z } from "zod";
import { readJson, withUser } from "@/lib/api";
import { updateCartItem } from "@/services/cart";
import { cartForWeb } from "@/services/groups";

const body = z.object({ quantity: z.number().int().min(0).max(20) });

export const PATCH = withUser(async (user, req, ctx: RouteContext<"/api/cart/items/[dishId]">) => {
  const { dishId } = await ctx.params;
  await updateCartItem(user, dishId, body.parse(await readJson(req)).quantity);
  return cartForWeb(user);
});

export const DELETE = withUser(async (user, _req, ctx: RouteContext<"/api/cart/items/[dishId]">) => {
  const { dishId } = await ctx.params;
  await updateCartItem(user, dishId, 0);
  return cartForWeb(user);
});
