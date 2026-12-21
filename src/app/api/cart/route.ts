import { withUser } from "@/lib/api";
import { clearCart, viewCart } from "@/services/cart";

export const GET = withUser(async (user) => viewCart(user));
export const DELETE = withUser(async (user) => clearCart(user));
