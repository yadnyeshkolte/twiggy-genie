import { withUser } from "@/lib/api";
import { cancelOrder } from "@/services/orders";

export const POST = withUser(async (user, _req, ctx: RouteContext<"/api/orders/[id]/cancel">) => {
  const { id } = await ctx.params;
  return cancelOrder(user, id);
});
