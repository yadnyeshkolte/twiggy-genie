import { z } from "zod";
import { withUser } from "@/lib/api";
import { searchRestaurants } from "@/services/catalog";

const num = z.coerce.number().optional();
const query = z.object({
  query: z.string().max(100).optional(),
  cuisine: z.string().max(40).optional(),
  city: z.string().max(40).optional(),
  veg_only: z.enum(["true", "false"]).transform((v) => v === "true").optional(),
  max_price: num,
  min_rating: num,
  max_eta_minutes: num,
  min_spice: num,
  max_spice: num,
  include_closed: z.enum(["true", "false"]).transform((v) => v === "true").optional(),
  limit: num,
});

/** GET /api/restaurants?query=biryani&veg_only=true&max_price=300&max_eta_minutes=30 */
export const GET = withUser(async (user, req) => {
  const params = Object.fromEntries(new URL(req.url).searchParams);
  return searchRestaurants(user, query.parse(params));
});
