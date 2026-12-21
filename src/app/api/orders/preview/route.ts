import { withUser } from "@/lib/api";
import { previewOrder } from "@/services/orders";

export const POST = withUser(async (user) => previewOrder(user));
