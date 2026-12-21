import { z } from "zod";
import { readJson, withUser } from "@/lib/api";
import { addToCart } from "@/services/cart";

const body = z.object({
  dish_id: z.string().max(10),
  quantity: z.number().int().min(1).max(20).default(1),
  replace_cart: z.boolean().default(false),
});

export const POST = withUser(async (user, req) => {
  const b = body.parse(await readJson(req));
  return addToCart(user, b.dish_id, b.quantity, b.replace_cart);
});
