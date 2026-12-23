import { withUser } from "@/lib/api";
import { startGroupOrder, stopGroupOrder } from "@/services/groups";

/** The signed-in host opens a share link for their cart's restaurant, or stops sharing it. */
export const POST = withUser(async (user) => startGroupOrder(user));
export const DELETE = withUser(async (user) => stopGroupOrder(user));
