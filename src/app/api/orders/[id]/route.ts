import { withUser } from "@/lib/api";
import { trackOrder } from "@/services/orders";

export const GET = withUser(async (user, _req, ctx: RouteContext<"/api/orders/[id]">) => {
  const { id } = await ctx.params;
  return trackOrder(user, id);
});
