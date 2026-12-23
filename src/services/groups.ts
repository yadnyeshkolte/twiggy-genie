import { randomBytes } from "node:crypto";
import { and, desc, eq, gt, isNull, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import type { User } from "@/db/schema";
import { DomainError } from "@/lib/errors";
import { GROUP_HOURS, GROUP_MAX_LINES, GUEST_MAX_QTY, cleanGuestName, firstName } from "@/lib/groups";
import { type Diet, dishBlocks } from "@/lib/guardrails";
import { MAX_QTY_PER_ITEM, assertDishAllowed, cartRows, lockCart, viewCart } from "./cart";
import { getRestaurantAndDish } from "./catalog";

type Group = typeof schema.groupOrders.$inferSelect;

const isOpen = (g: Group) => !g.closedAt && g.expiresAt.getTime() > Date.now();
const linkOf = (g: Group) => ({ group_id: g.id, path: `/group/${g.id}`, restaurant_id: g.restaurantId, expires_at: g.expiresAt.toISOString() });

async function openGroupOf(hostId: string) {
  const [g] = await db
    .select()
    .from(schema.groupOrders)
    .where(and(eq(schema.groupOrders.hostId, hostId), isNull(schema.groupOrders.closedAt), gt(schema.groupOrders.expiresAt, new Date())))
    .orderBy(desc(schema.groupOrders.createdAt))
    .limit(1);
  return g ?? null;
}

/** The host shares their cart's restaurant: friends can add from it until the order is placed or 3 hours pass. */
export async function startGroupOrder(host: User) {
  const cart = await viewCart(host);
  if (!cart.restaurant) throw new DomainError("CART_EMPTY", "Add a dish first, so friends know which restaurant you're ordering from.");
  const existing = await openGroupOf(host.id);
  if (existing?.restaurantId === cart.restaurant.id) return linkOf(existing);
  if (existing) await stopGroupOrder(host); // the cart moved to another restaurant: the old link closes
  const [g] = await db
    .insert(schema.groupOrders)
    .values({
      id: `grp_${randomBytes(12).toString("base64url")}`, // the link is the only key, so it must be unguessable
      hostId: host.id,
      restaurantId: cart.restaurant.id,
      expiresAt: new Date(Date.now() + GROUP_HOURS * 3600_000),
    })
    .returning();
  return linkOf(g);
}

export async function stopGroupOrder(host: User) {
  await db
    .update(schema.groupOrders)
    .set({ closedAt: new Date() })
    .where(and(eq(schema.groupOrders.hostId, host.id), isNull(schema.groupOrders.closedAt)));
  return { stopped: true };
}

/**
 * The cart for the web app: what view_cart returns, plus who added each dish and the open group link.
 * MCP clients get view_cart without these on purpose: friends' names are free text typed on a public page,
 * so they never reach a model, and the typed output schema stays as published.
 */
export async function cartForWeb(user: User) {
  const cart = await viewCart(user);
  const rows = await db
    .select({ dishId: schema.cartItems.dishId, addedBy: schema.cartItems.addedBy })
    .from(schema.cartItems)
    .where(eq(schema.cartItems.userId, user.id));
  const addedBy = new Map(rows.map((r) => [r.dishId, r.addedBy]));
  const group = await openGroupOf(user.id);
  return {
    ...cart,
    items: cart.items.map((i) => ({ ...i, added_by: addedBy.get(i.dish_id) ?? [] })),
    group: group && linkOf(group),
  };
}

async function loadGroup(groupId: string) {
  const [row] = await db
    .select({ group: schema.groupOrders, host: schema.users, restaurant: schema.restaurants })
    .from(schema.groupOrders)
    .innerJoin(schema.users, eq(schema.users.id, schema.groupOrders.hostId))
    .innerJoin(schema.restaurants, eq(schema.restaurants.id, schema.groupOrders.restaurantId))
    .where(eq(schema.groupOrders.id, groupId));
  if (!row) throw new DomainError("NOT_FOUND", "This group order link doesn't exist. Ask your friend to send it again.");
  return row;
}

/**
 * What a friend sees on the shared page. Only the host's first name: never their address, email, budget,
 * diet or allergies. The menu lists only dishes that fit the host's rules, because the host eats from and
 * pays for this order, and every add is checked again on the server.
 */
export async function groupView(groupId: string) {
  const { group, host, restaurant } = await loadGroup(groupId);
  const open = isOpen(group);
  const profile = { diet: host.diet as Diet, allergens: host.allergens };
  const dishes = open ? await db.select().from(schema.dishes).where(eq(schema.dishes.restaurantId, restaurant.id)).orderBy(schema.dishes.id) : [];
  const items = (await cartRows(host.id))
    .filter((r) => r.restaurant.id === group.restaurantId)
    .map((r) => ({ name: r.dish.name, veg_type: r.dish.vegType, quantity: r.item.quantity, line_total: r.dish.price * r.item.quantity, added_by: r.item.addedBy }));
  return {
    group_id: group.id,
    open,
    status: open ? "open" : group.closedAt ? "closed" : "expired",
    host_name: firstName(host.name),
    restaurant: { name: restaurant.name, cuisine: restaurant.cuisine, is_open: restaurant.isOpen },
    expires_at: group.expiresAt.toISOString(),
    menu: dishes
      .filter((d) => dishBlocks(profile, d, restaurant).length === 0)
      .map((d) => ({ dish_id: d.id, name: d.name, price: d.price, veg_type: d.vegType, spice_level: d.spiceLevel })),
    items,
    total: items.reduce((s, i) => s + i.line_total, 0),
    max_quantity: GUEST_MAX_QTY,
  };
}

/** A friend adds a dish to the host's cart. Every rule is checked here, not on the page. */
export async function addGuestDish(groupId: string, input: { name: unknown; dishId: string; quantity: number }) {
  const name = cleanGuestName(input.name);
  if (!Number.isInteger(input.quantity) || input.quantity < 1 || input.quantity > GUEST_MAX_QTY) {
    throw new DomainError("INVALID_QUANTITY", `Add 1 to ${GUEST_MAX_QTY} at a time.`);
  }
  const { group, host, restaurant } = await loadGroup(groupId);
  const hostName = firstName(host.name);
  if (!isOpen(group)) throw new DomainError("GROUP_CLOSED", `This group order is closed. Ask ${hostName} for a new link.`);

  const { dish } = await getRestaurantAndDish(input.dishId);
  if (dish.restaurantId !== group.restaurantId) {
    throw new DomainError("NOT_ON_THIS_MENU", `That dish isn't from ${restaurant.name}. Pick one from this menu.`);
  }
  try {
    assertDishAllowed(host, dish, restaurant); // the host's diet, allergies, delivery area, and the restaurant being open
  } catch (e) {
    // The specific reason would reveal the host's allergies to anyone holding the link, so keep it general.
    if (e instanceof DomainError) throw new DomainError("NOT_FOR_THIS_GROUP", `${dish.name} doesn't fit ${hostName}'s food rules, or can't be ordered right now.`);
    throw e;
  }

  await db.transaction(async (tx) => {
    await lockCart(tx, host.id);
    // Checked again under the lock: placing the order closes the link while holding the same lock.
    const [current] = await tx.select().from(schema.groupOrders).where(eq(schema.groupOrders.id, group.id));
    if (!isOpen(current)) throw new DomainError("GROUP_CLOSED", `This group order is closed. Ask ${hostName} for a new link.`);
    const rows = await cartRows(host.id, tx);
    if (rows.some((r) => r.restaurant.id !== group.restaurantId)) {
      throw new DomainError("GROUP_CART_MOVED", `${hostName} has moved to another restaurant, so this link can't add dishes any more.`);
    }
    const existing = rows.find((r) => r.dish.id === dish.id);
    if (!existing && rows.length >= GROUP_MAX_LINES) throw new DomainError("CART_FULL", "This order already has as many dishes as it can take.");
    if ((existing?.item.quantity ?? 0) + input.quantity > MAX_QTY_PER_ITEM) {
      throw new DomainError("INVALID_QUANTITY", `At most ${MAX_QTY_PER_ITEM} of one dish per order.`);
    }
    await tx
      .insert(schema.cartItems)
      .values({ userId: host.id, dishId: dish.id, quantity: input.quantity, addedBy: [name] })
      .onConflictDoUpdate({
        target: [schema.cartItems.userId, schema.cartItems.dishId],
        set: {
          quantity: sql`${schema.cartItems.quantity} + ${input.quantity}`,
          addedBy: sql`case when ${name}::text = any(${schema.cartItems.addedBy}) then ${schema.cartItems.addedBy} else array_append(${schema.cartItems.addedBy}, ${name}::text) end`,
        },
      });
  });
  return groupView(groupId);
}
