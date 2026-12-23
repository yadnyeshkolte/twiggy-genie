import { publicRoute } from "@/lib/api";
import { groupView } from "@/services/groups";

/** Public: anyone with the link sees the restaurant, the dishes that fit the host, and what's been added. */
export const GET = publicRoute(async (_req, ctx: RouteContext<"/api/groups/[id]">) => groupView((await ctx.params).id));
