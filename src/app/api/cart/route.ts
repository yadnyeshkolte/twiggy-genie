import { withUser } from "@/lib/api";
import { clearCart } from "@/services/cart";
import { cartForWeb } from "@/services/groups";

export const GET = withUser(async (user) => cartForWeb(user));
export const DELETE = withUser(async (user) => {
  await clearCart(user);
  return cartForWeb(user);
});
