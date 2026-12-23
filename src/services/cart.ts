import { createHash } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import type { User } from "@/db/schema";
import { DomainError } from "@/lib/errors";
import { deliveryEta, travelMinutes } from "@/lib/geo";
import { type Diet, HIGH_VALUE_THRESHOLD, dishBlocks, orderWarnings } from "@/lib/guardrails";
import { getRestaurantAndDish } from "./catalog";

export const MAX_QTY_PER_ITEM = 20;

/** Throw if this user may not have this dish in a cart. Used on add, on quantity change, and again at order time. */
function assertDishAllowed(user: User, dish: typeof schema.dishes.$inferSelect, restaurant: typeof schema.restaurants.$inferSelect) {
  const blocks = dishBlocks({ diet: user.diet as Diet, allergens: user.allergens }, dish, restaurant);
  if (blocks.length) {
    throw new DomainError(blocks[0].code, blocks.map((b) => b.message).join(" "), {
      dish_id: dish.id,
      blocked_reasons: blocks.map((b) => b.code),
    });
  }
  if (restaurant.city !== user.city) {
    throw new DomainError("OUT_OF_DELIVERY_AREA", `${restaurant.name} is in ${restaurant.city}; the user's delivery address is in ${user.city}.`);
  }
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * Serialise every change to one user's cart. Friends add through a group link while the host changes the
 * cart or places the order, so each writer takes this row lock first and the others wait their turn.
 */
export async function lockCart(tx: Tx, userId: string) {
  await tx.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.id, userId)).for("update");
}

/** Replacing the cart would silently drop dishes friends added through a group link, so it is refused. */
function assertNoFriendsDishes(rows: { item: { addedBy: string[] } }[]) {
  if (rows.some((r) => r.item.addedBy.length > 0)) {
    throw new DomainError(
      "GROUP_ORDER_OPEN",
      "Friends have added dishes to this cart through a group order link, and replacing the cart would remove them. Use add_to_cart or update_cart_item instead, then call preview_order without items.",
    );
  }
}

async function cartRows(userId: string, q: typeof db | Tx = db) {
  return q
    .select({ item: schema.cartItems, dish: schema.dishes, restaurant: schema.restaurants })
    .from(schema.cartItems)
    .innerJoin(schema.dishes, eq(schema.dishes.id, schema.cartItems.dishId))
    .innerJoin(schema.restaurants, eq(schema.restaurants.id, schema.dishes.restaurantId))
    .where(eq(schema.cartItems.userId, userId))
    .orderBy(schema.cartItems.addedAt);
}

/** Deterministic fingerprint of what is being bought, so a confirmation can't be reused for a different cart. */
export function hashCart(lines: { dishId: string; quantity: number; unitPrice: number }[]): string {
  const canonical = [...lines]
    .sort((a, b) => a.dishId.localeCompare(b.dishId))
    .map((l) => `${l.dishId}:${l.quantity}:${l.unitPrice}`)
    .join("|");
  return createHash("sha256").update(canonical).digest("hex");
}

export async function viewCart(user: User, q: typeof db | Tx = db) {
  const rows = await cartRows(user.id, q);
  const profile = { diet: user.diet as Diet, allergens: user.allergens };
  const items = rows.map(({ item, dish, restaurant }) => ({
    dish_id: dish.id,
    name: dish.name,
    quantity: item.quantity,
    unit_price: dish.price,
    line_total: dish.price * item.quantity,
    veg_type: dish.vegType,
    spice_level: dish.spiceLevel,
    allergens: dish.allergens,
    prep_minutes: dish.prepMinutes,
    // Re-checked on every read in case the profile changed after the item was added.
    problems: dishBlocks(profile, dish, restaurant).map((b) => b.message),
  }));
  const restaurant = rows[0]?.restaurant ?? null;
  const total = items.reduce((s, i) => s + i.line_total, 0);
  const prep = items.length ? Math.max(...items.map((i) => i.prep_minutes)) : 0;
  const travel = restaurant ? travelMinutes(restaurant, user) : 0;
  return {
    restaurant: restaurant && { id: restaurant.id, name: restaurant.name, is_open: restaurant.isOpen },
    items,
    item_count: items.reduce((s, i) => s + i.quantity, 0),
    total,
    currency: "INR",
    eta_minutes: restaurant ? deliveryEta(prep, travel) : null,
    prep_minutes: prep,
    travel_minutes: travel,
    budget: user.defaultBudget,
    warnings: orderWarnings(total, user.defaultBudget),
    high_value_threshold: HIGH_VALUE_THRESHOLD,
    cart_hash: hashCart(items.map((i) => ({ dishId: i.dish_id, quantity: i.quantity, unitPrice: i.unit_price }))),
  };
}

export async function addToCart(user: User, dishId: string, quantity = 1, replaceCart = false) {
  if (!Number.isInteger(quantity) || quantity < 1) throw new DomainError("INVALID_QUANTITY", "Quantity must be a positive whole number.");
  const { dish, restaurant } = await getRestaurantAndDish(dishId);
  assertDishAllowed(user, dish, restaurant);

  await db.transaction(async (tx) => {
    await lockCart(tx, user.id);
    const current = await cartRows(user.id, tx);
    const otherRestaurant = current.find((r) => r.restaurant.id !== restaurant.id)?.restaurant;
    if (otherRestaurant) {
      if (!replaceCart) {
        throw new DomainError(
          "CART_HAS_OTHER_RESTAURANT",
          `The cart already has items from ${otherRestaurant.name}. A cart can only hold one restaurant; ask the user, then retry with replace_cart=true to start a new cart.`,
        );
      }
      assertNoFriendsDishes(current);
      await tx.delete(schema.cartItems).where(eq(schema.cartItems.userId, user.id));
    }

    const existing = current.find((r) => r.dish.id === dish.id && !otherRestaurant)?.item.quantity ?? 0;
    if (existing + quantity > MAX_QTY_PER_ITEM) {
      throw new DomainError("INVALID_QUANTITY", `At most ${MAX_QTY_PER_ITEM} of one dish per order.`);
    }
    await tx
      .insert(schema.cartItems)
      .values({ userId: user.id, dishId: dish.id, quantity })
      .onConflictDoUpdate({
        target: [schema.cartItems.userId, schema.cartItems.dishId],
        set: { quantity: sql`${schema.cartItems.quantity} + ${quantity}` },
      });
  });
  return viewCart(user);
}

/**
 * Make the cart exactly these dishes: the whole order, which is what preview_order's items mean.
 * Every dish is checked against every rule (diet, allergens, closed, delivery area, one restaurant,
 * quantity) before anything changes, so a rejected call leaves the cart as it was. The cart is then
 * replaced in one transaction with exact quantities, so a repeated call cannot double the order and two
 * previews at the same moment cannot interleave. Replacing also lets the model move to another restaurant
 * after a bill came back over the user's limit; the first version merged into the cart, which left the
 * over-limit dish behind and made every later preview fail (eval run 2, intents 15 and 34).
 */
export async function setCartItems(user: User, items: { dishId: string; quantity: number }[]) {
  const wanted = new Map<string, number>(); // dish id -> quantity, with repeated ids added up
  const restaurants = new Set<string>();
  for (const { dishId, quantity } of items) {
    if (!Number.isInteger(quantity) || quantity < 1) throw new DomainError("INVALID_QUANTITY", "Quantity must be a positive whole number.");
    const { dish, restaurant } = await getRestaurantAndDish(dishId);
    assertDishAllowed(user, dish, restaurant);
    restaurants.add(restaurant.id);
    wanted.set(dish.id, (wanted.get(dish.id) ?? 0) + quantity);
  }
  if (restaurants.size > 1) {
    throw new DomainError("CART_HAS_OTHER_RESTAURANT", "These dishes come from different restaurants. One order can only hold one restaurant.");
  }
  if ([...wanted.values()].some((q) => q > MAX_QTY_PER_ITEM)) {
    throw new DomainError("INVALID_QUANTITY", `At most ${MAX_QTY_PER_ITEM} of one dish per order.`);
  }
  await db.transaction(async (tx) => {
    // Lock the user's row: a second replace or a friend's add waits for this one instead of mixing with it.
    await lockCart(tx, user.id);
    assertNoFriendsDishes(await cartRows(user.id, tx));
    await tx.delete(schema.cartItems).where(eq(schema.cartItems.userId, user.id));
    await tx.insert(schema.cartItems).values([...wanted].map(([dishId, quantity]) => ({ userId: user.id, dishId, quantity })));
  });
}

/** Set an exact quantity ("make it two"); 0 removes the dish ("swap the paneer" = remove + add). */
export async function updateCartItem(user: User, dishId: string, quantity: number) {
  if (!Number.isInteger(quantity) || quantity < 0 || quantity > MAX_QTY_PER_ITEM) {
    throw new DomainError("INVALID_QUANTITY", `Quantity must be a whole number from 0 to ${MAX_QTY_PER_ITEM}.`);
  }
  const id = dishId.toUpperCase();
  const where = and(eq(schema.cartItems.userId, user.id), eq(schema.cartItems.dishId, id));
  const [row] = await db.select().from(schema.cartItems).where(where);
  if (!row) throw new DomainError("NOT_IN_CART", `Dish ${id} is not in the cart.`);
  if (quantity === 0) await db.delete(schema.cartItems).where(where);
  else await db.update(schema.cartItems).set({ quantity }).where(where);
  return viewCart(user);
}

export async function clearCart(user: User) {
  await db.delete(schema.cartItems).where(eq(schema.cartItems.userId, user.id));
  return viewCart(user);
}

export { assertDishAllowed, cartRows };
