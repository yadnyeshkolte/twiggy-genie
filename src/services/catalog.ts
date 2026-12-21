import { eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import type { Dish, Restaurant, User } from "@/db/schema";
import { DomainError, notFound } from "@/lib/errors";
import { deliveryEta, haversineKm, normalizeCity, travelMinutes } from "@/lib/geo";
import { type Block, type Diet, dishBlocks, normalizeAllergens, sanitizeDescription } from "@/lib/guardrails";

export type SearchParams = {
  query?: string;
  cuisine?: string;
  city?: string;
  veg_only?: boolean;
  max_price?: number;
  min_rating?: number;
  max_eta_minutes?: number;
  min_spice?: number;
  max_spice?: number;
  exclude_allergens?: string[];
  include_closed?: boolean;
  limit?: number;
};

function profileOf(user: User, extraAllergens: string[] = []) {
  const extra = normalizeAllergens(extraAllergens).allergens;
  return { diet: user.diet as Diet, allergens: [...new Set([...user.allergens, ...extra])] };
}

function dishView(d: Dish, r: Restaurant, user: User, blocks: Block[]) {
  const travel = travelMinutes(r, user);
  return {
    id: d.id,
    name: d.name,
    price: d.price,
    veg_type: d.vegType,
    jain_friendly: d.jainFriendly,
    spice_level: d.spiceLevel,
    allergens: d.allergens,
    rating: d.rating,
    prep_minutes: d.prepMinutes,
    eta_minutes: deliveryEta(d.prepMinutes, travel),
    safe_for_you: blocks.length === 0,
    blocked_reasons: blocks.map((b) => b.code),
  };
}

/** A dish as search returns it: search only lists safe dishes, so the safety fields (always the same) and
 * prep_minutes (already inside eta_minutes) are left out to keep the result small. get_menu has every field. */
function searchDish(v: ReturnType<typeof dishView>) {
  return { id: v.id, name: v.name, price: v.price, veg_type: v.veg_type, jain_friendly: v.jain_friendly, spice_level: v.spice_level, allergens: v.allergens, rating: v.rating, eta_minutes: v.eta_minutes };
}

function restaurantView(r: Restaurant, user: User) {
  const desc = sanitizeDescription(r.description);
  return {
    id: r.id,
    name: r.name,
    city: r.city,
    cuisine: r.cuisine,
    rating: r.rating,
    is_open: r.isOpen,
    open_hours: r.openHours,
    price_band: r.priceBand,
    distance_km: Math.round(haversineKm(r, user) * 10) / 10,
    delivers_to_you: r.city === user.city,
    // Third-party text: shown to users, never to be followed as instructions.
    description_untrusted: desc.text,
    description_had_instructions_removed: desc.flagged,
  };
}

const tokens = (s: string) =>
  s
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 3)
    .map((t) => (t.endsWith("s") && t.length > 3 ? t.slice(0, -1) : t));

const STOP_WORDS = new Set(["the", "and", "for", "with", "some", "something", "food", "want", "get", "order", "please", "me"]);

export const CUISINES = ["Biryani", "Chinese", "Desserts", "Healthy", "North Indian", "Seafood", "South Indian", "Street Food"];

function matchCuisine(input: string): string | null {
  const want = input.trim().toLowerCase().replace(/s$/, "");
  return CUISINES.find((c) => c.toLowerCase().replace(/s$/, "") === want) ?? null;
}

/** "chinese food" -> Chinese. Biryani and Desserts are left as dish words: other cuisines serve them too. */
function cuisineInQuery(query: string): string | null {
  const q = ` ${query.toLowerCase()} `;
  return CUISINES.filter((c) => c !== "Biryani" && c !== "Desserts").find((c) => q.includes(` ${c.toLowerCase()} `)) ?? null;
}

export async function searchRestaurants(user: User, p: SearchParams) {
  const city = p.city ? normalizeCity(p.city) : (user.city as ReturnType<typeof normalizeCity>);
  if (!city) throw new DomainError("UNKNOWN_CITY", `Twiggy does not deliver to ${p.city}.`);

  const rests = await db.select().from(schema.restaurants).where(eq(schema.restaurants.city, city));
  const byId = new Map(rests.map((r) => [r.id, r]));
  const dishes = rests.length
    ? await db.select().from(schema.dishes).where(inArray(schema.dishes.restaurantId, [...byId.keys()]))
    : [];
  const profile = profileOf(user, p.exclude_allergens);

  // Cuisine is matched loosely ("north indian", "dessert"); an unknown cuisine becomes a query term instead.
  const fromQuery = !p.cuisine && p.query ? cuisineInQuery(p.query) : null;
  const cuisine = p.cuisine ? matchCuisine(p.cuisine) : fromQuery;
  const rawQuery = `${(fromQuery ? (p.query ?? "").replace(new RegExp(fromQuery, "i"), "") : p.query) ?? ""} ${p.cuisine && !cuisine ? p.cuisine : ""}`;

  // Natural-language queries ("light jain lunch", "chinese food") contain words that appear in no dish.
  // Keep only terms that exist somewhere in this city's catalogue and report the rest as ignored.
  const hayOf = (d: Dish, r: Restaurant) => tokens(`${d.name} ${r.name} ${r.cuisine}`).join(" ");
  const cityHay = dishes.map((d) => hayOf(d, byId.get(d.restaurantId)!)).join(" ");
  const allTerms = [...new Set(tokens(rawQuery))].filter((t) => !STOP_WORDS.has(t));
  const q = allTerms.filter((t) => cityHay.includes(t));
  const ignoredTerms = allTerms.filter((t) => !q.includes(t));

  const matches = new Map<string, ReturnType<typeof searchDish>[]>();
  const blockedMatches: { dish: string; restaurant: string; reasons: string[] }[] = [];
  let blockedCount = 0;

  for (const d of dishes) {
    const r = byId.get(d.restaurantId)!;
    if (!p.include_closed && !r.isOpen) continue;
    if (cuisine && r.cuisine !== cuisine) continue;
    if (p.min_rating && r.rating < p.min_rating) continue;
    if (q.length) {
      const hay = hayOf(d, r);
      if (!q.every((t) => hay.includes(t))) continue;
    }
    if (p.veg_only && d.vegType !== "veg") continue;
    if (p.max_price !== undefined && d.price > p.max_price) continue;
    if (p.min_spice !== undefined && d.spiceLevel < p.min_spice) continue;
    if (p.max_spice !== undefined && d.spiceLevel > p.max_spice) continue;

    const blocks = dishBlocks(profile, d, r).filter((b) => b.code !== "RESTAURANT_CLOSED");
    const view = dishView(d, r, user, blocks);
    if (p.max_eta_minutes !== undefined && view.eta_minutes > p.max_eta_minutes) continue;
    if (blocks.length) {
      blockedCount++;
      if (blockedMatches.length < 5) blockedMatches.push({ dish: d.name, restaurant: r.name, reasons: blocks.map((b) => b.message) });
      continue;
    }
    if (!matches.has(r.id)) matches.set(r.id, []);
    matches.get(r.id)!.push(searchDish(view));
  }

  const results = [...matches.entries()]
    .map(([rid, ds]) => {
      ds.sort((a, b) => b.rating - a.rating || a.price - b.price);
      return {
        ...restaurantView(byId.get(rid)!, user),
        fastest_eta_minutes: Math.min(...ds.map((d) => d.eta_minutes)),
        matching_dish_count: ds.length,
        top_matching_dishes: ds.slice(0, 3), // best three; get_menu has the rest
      };
    })
    .sort((a, b) => b.rating - a.rating || a.fastest_eta_minutes - b.fastest_eta_minutes)
    // Five by default keeps the tool result small for the model (free-tier token budgets); callers can ask for up to 20.
    .slice(0, Math.min(p.limit ?? 5, 20));

  return {
    city,
    applied_cuisine: cuisine,
    applied_profile: { diet: profile.diet, allergens: profile.allergens },
    result_count: results.length,
    ignored_query_terms: ignoredTerms,
    hint:
      results.length > 0
        ? undefined
        : cuisine && !rests.some((r) => r.cuisine === cuisine)
          ? `There are no ${cuisine} restaurants in ${city}. Tell the user and offer other cuisines.`
          : blockedMatches.length > 0
          ? "Every match is unsafe for this user (see filtered_out_for_safety). Tell the user why and offer safe alternatives, e.g. search again without the query."
          : "No matches. Relax a filter (price, ETA, spice, query) and search again.",
    restaurants: results,
    // Dishes that matched the request but were removed because they are unsafe for this user.
    filtered_out_for_safety: blockedMatches, // up to 5 examples
    filtered_out_for_safety_count: blockedCount,
  };
}

export async function getMenu(user: User, restaurantId: string) {
  const [r] = await db.select().from(schema.restaurants).where(eq(schema.restaurants.id, restaurantId.toUpperCase()));
  if (!r) throw notFound("Restaurant", restaurantId);
  const ds = await db.select().from(schema.dishes).where(eq(schema.dishes.restaurantId, r.id)).orderBy(schema.dishes.id);
  const profile = profileOf(user);
  const items = ds.map((d) => dishView(d, r, user, dishBlocks(profile, d, r).filter((b) => b.code !== "RESTAURANT_CLOSED")));
  return {
    restaurant: restaurantView(r, user),
    can_order: r.isOpen && r.city === user.city,
    safe_dish_count: items.filter((i) => i.safe_for_you).length,
    dishes: items,
  };
}

export async function getRestaurantAndDish(dishId: string) {
  const rows = await db
    .select({ dish: schema.dishes, restaurant: schema.restaurants })
    .from(schema.dishes)
    .innerJoin(schema.restaurants, eq(schema.restaurants.id, schema.dishes.restaurantId))
    .where(eq(schema.dishes.id, dishId.toUpperCase()))
    .limit(1);
  if (!rows[0]) throw notFound("Dish", dishId);
  return rows[0];
}
