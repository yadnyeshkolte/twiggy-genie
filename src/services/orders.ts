import { randomBytes } from "node:crypto";
import { and, desc, eq, isNull } from "drizzle-orm";
import { db, schema } from "@/db";
import type { Order, User } from "@/db/schema";
import { DomainError, notFound } from "@/lib/errors";
import { HIGH_VALUE_THRESHOLD, orderWarnings, unenforceableAllergens } from "@/lib/guardrails";
import { CANCELLABLE, SIM_SPEED, orderState } from "@/lib/simulator";
import { assertDishAllowed, cartRows, lockCart, setCartItems, viewCart } from "./cart";
import { fullAddress } from "@/lib/geo";

export const CONFIRMATION_TTL_MS = 10 * 60 * 1000;
const newId = (prefix: string) => `${prefix}_${randomBytes(12).toString("base64url")}`;

/**
 * Step 1 of ordering. Validates the cart, freezes a snapshot (hash + total) and returns a
 * short-lived confirmation id. The caller must show this preview to the user and get a "yes".
 */
export async function previewOrder(user: User, spendingLimit?: number, items?: { dishId: string; quantity: number }[]) {
  // Optional shortcut: fill the cart and preview in one tool call. Each model call counts against the free
  // tier's requests-per-minute, so add_to_cart followed by preview_order costs one more than needed.
  if (items?.length) await setCartItems(user, items);
  const cart = await viewCart(user);
  if (!cart.restaurant || cart.items.length === 0) throw new DomainError("CART_EMPTY", "The cart is empty. Add dishes first.");
  if (!cart.restaurant.is_open) throw new DomainError("RESTAURANT_CLOSED", `${cart.restaurant.name} is closed and cannot take orders.`);
  const problems = cart.items.flatMap((i) => i.problems);
  if (problems.length) throw new DomainError("CART_HAS_BLOCKED_ITEMS", problems.join(" "));

  const warnings = orderWarnings(cart.total, user.defaultBudget, spendingLimit);
  const id = newId("cnf");
  const expiresAt = new Date(Date.now() + CONFIRMATION_TTL_MS);
  await db.insert(schema.orderConfirmations).values({
    id,
    userId: user.id,
    cartHash: cart.cart_hash,
    total: cart.total,
    warnings,
    expiresAt,
  });

  const needsAck = warnings.length > 0;
  return {
    confirmation_id: id,
    expires_at: expiresAt.toISOString(),
    restaurant: cart.restaurant,
    items: cart.items.map(({ dish_id, name, quantity, unit_price, line_total }) => ({ dish_id, name, quantity, unit_price, line_total })),
    total: cart.total,
    currency: "INR",
    eta_minutes: cart.eta_minutes,
    delivery_address: fullAddress(user.addressLine, user.city),
    warnings,
    spending_limit: spendingLimit ?? null,
    requires_acknowledgement: needsAck,
    allergens_not_checkable: unenforceableAllergens(user.allergens),
    next_step: needsAck
      ? warnings.includes("OVER_YOUR_LIMIT")
        ? `The total ₹${cart.total} is above the ₹${spendingLimit} the user asked to stay under. Prefer changing the cart to fit; if nothing fits, say so and ask whether they want to go over. Only if they explicitly agree, call place_order with acknowledge_warnings=true.`
        : `Show this preview and the warnings (${warnings.join(", ")}; high-value threshold ₹${HIGH_VALUE_THRESHOLD}, budget ₹${user.defaultBudget}) to the user and ask them again explicitly. Only after they confirm, call place_order with this confirmation_id and acknowledge_warnings=true.`
      : "Show this preview to the user and wait for an explicit yes. Then call place_order with this confirmation_id.",
  };
}

/** Step 2. Only succeeds with a valid, unexpired, unused confirmation for this exact cart. */
export async function placeOrder(user: User, confirmationId: string, acknowledgeWarnings = false) {
  return db.transaction(async (tx) => {
    // Hold the cart still: a friend's dish added mid-order waits, instead of being cleared without being ordered.
    await lockCart(tx, user.id);
    const [conf] = await tx
      .select()
      .from(schema.orderConfirmations)
      .where(and(eq(schema.orderConfirmations.id, confirmationId), eq(schema.orderConfirmations.userId, user.id)))
      .for("update");
    if (!conf) throw new DomainError("INVALID_CONFIRMATION", "Unknown confirmation_id. Call preview_order first and confirm with the user.");
    if (conf.usedAt) {
      const [existing] = await tx.select({ id: schema.orders.id }).from(schema.orders).where(eq(schema.orders.confirmationId, conf.id));
      throw new DomainError("CONFIRMATION_ALREADY_USED", "This confirmation was already used to place an order.", { order_id: existing?.id });
    }
    if (conf.expiresAt.getTime() < Date.now()) {
      throw new DomainError("CONFIRMATION_EXPIRED", "This confirmation has expired. Call preview_order again and re-confirm with the user.");
    }

    const cart = await viewCart(user, tx);
    if (cart.cart_hash !== conf.cartHash || cart.items.length === 0) {
      throw new DomainError("CART_CHANGED", "The cart changed after preview. Call preview_order again and re-confirm with the user.");
    }
    if (conf.warnings.length && !acknowledgeWarnings) {
      throw new DomainError(
        "ACKNOWLEDGEMENT_REQUIRED",
        `This order has warnings (${conf.warnings.join(", ")}, total ₹${conf.total}). Ask the user again and pass acknowledge_warnings=true only after they explicitly agree.`,
      );
    }
    // Re-check every rule at order time: the restaurant may have closed or the profile may have changed.
    const rows = await cartRows(user.id, tx);
    for (const { dish, restaurant } of rows) assertDishAllowed(user, dish, restaurant);

    const used = await tx
      .update(schema.orderConfirmations)
      .set({ usedAt: new Date() })
      .where(and(eq(schema.orderConfirmations.id, conf.id), isNull(schema.orderConfirmations.usedAt)))
      .returning({ id: schema.orderConfirmations.id });
    if (used.length === 0) throw new DomainError("CONFIRMATION_ALREADY_USED", "This confirmation was already used.");

    const [order] = await tx
      .insert(schema.orders)
      .values({
        id: newId("ord"),
        userId: user.id,
        restaurantId: cart.restaurant!.id,
        confirmationId: conf.id,
        items: cart.items.map((i) => ({ dishId: i.dish_id, name: i.name, quantity: i.quantity, unitPrice: i.unit_price })),
        total: cart.total,
        // The address always comes from the user's profile, never from tool arguments or restaurant text.
        deliveryAddress: fullAddress(user.addressLine, user.city),
        prepMinutes: cart.prep_minutes,
        travelMinutes: cart.travel_minutes,
      })
      .returning();
    await tx.delete(schema.cartItems).where(eq(schema.cartItems.userId, user.id));
    // The group link has done its job; an old link must not add to the host's next cart.
    await tx.update(schema.groupOrders).set({ closedAt: new Date() }).where(and(eq(schema.groupOrders.hostId, user.id), isNull(schema.groupOrders.closedAt)));
    return orderView(order, cart.restaurant!.name);
  });
}

export function orderView(o: Order, restaurantName?: string) {
  const state = orderState(o);
  return {
    order_id: o.id,
    restaurant_id: o.restaurantId,
    restaurant_name: restaurantName,
    items: o.items.map((i) => ({ dish_id: i.dishId, name: i.name, quantity: i.quantity, unit_price: i.unitPrice })),
    total: o.total,
    currency: "INR",
    delivery_address: o.deliveryAddress,
    placed_at: o.placedAt.toISOString(),
    eta_minutes: o.prepMinutes + o.travelMinutes,
    status: state.status,
    timeline: state.timeline,
    estimated_delivery_at: state.estimated_delivery_at,
    can_cancel: CANCELLABLE.includes(state.status),
    simulation_speed: `${SIM_SPEED}x`,
  };
}

async function loadOrder(user: User, orderId?: string) {
  const base = db
    .select({ order: schema.orders, restaurantName: schema.restaurants.name })
    .from(schema.orders)
    .innerJoin(schema.restaurants, eq(schema.restaurants.id, schema.orders.restaurantId));
  // Scoped to the caller: another user's order id behaves exactly like a missing one.
  const [row] = orderId
    ? await base.where(and(eq(schema.orders.id, orderId), eq(schema.orders.userId, user.id)))
    : await base.where(eq(schema.orders.userId, user.id)).orderBy(desc(schema.orders.placedAt)).limit(1);
  if (!row) throw orderId ? notFound("Order", orderId) : new DomainError("NOT_FOUND", "This user has no orders yet.");
  return row;
}

export async function trackOrder(user: User, orderId?: string) {
  const { order, restaurantName } = await loadOrder(user, orderId);
  return orderView(order, restaurantName);
}

export async function cancelOrder(user: User, orderId: string) {
  const { order, restaurantName } = await loadOrder(user, orderId);
  const view = orderView(order, restaurantName);
  if (!view.can_cancel) {
    throw new DomainError("CANNOT_CANCEL", `Order ${order.id} is ${view.status} and can no longer be cancelled.`);
  }
  const [updated] = await db
    .update(schema.orders)
    .set({ cancelledAt: new Date() })
    .where(and(eq(schema.orders.id, order.id), eq(schema.orders.userId, user.id), isNull(schema.orders.cancelledAt)))
    .returning();
  return orderView(updated ?? order, restaurantName);
}

export async function listOrders(user: User, limit = 10) {
  const rows = await db
    .select({ order: schema.orders, restaurantName: schema.restaurants.name })
    .from(schema.orders)
    .innerJoin(schema.restaurants, eq(schema.restaurants.id, schema.orders.restaurantId))
    .where(eq(schema.orders.userId, user.id))
    .orderBy(desc(schema.orders.placedAt))
    .limit(limit);
  return rows.map((r) => orderView(r.order, r.restaurantName));
}
