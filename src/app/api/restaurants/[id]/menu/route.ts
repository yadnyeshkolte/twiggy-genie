import { withUser } from "@/lib/api";
import { getMenu } from "@/services/catalog";

export const GET = withUser(async (user, _req, ctx: RouteContext<"/api/restaurants/[id]/menu">) => {
  const { id } = await ctx.params;
  return getMenu(user, id);
});
