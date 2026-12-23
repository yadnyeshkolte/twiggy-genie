import {
  boolean,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  real,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

export const dietEnum = pgEnum("diet", ["veg", "jain", "eggetarian", "nonveg"]);
export const vegTypeEnum = pgEnum("veg_type", ["veg", "egg", "nonveg"]);
export const tokenKindEnum = pgEnum("token_kind", ["web", "mcp", "eval"]);

/** A Twiggy customer. Eval users are created by POST /api/eval/token and have no password. */
export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash"),
  name: text("name").notNull(),
  city: text("city").notNull(),
  addressLine: text("address_line").notNull(),
  lat: real("lat").notNull(),
  lng: real("lng").notNull(),
  diet: dietEnum("diet").notNull().default("nonveg"),
  allergens: text("allergens").array().notNull().default([]),
  defaultBudget: integer("default_budget").notNull().default(500),
  isEval: boolean("is_eval").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Opaque bearer tokens. Only the SHA-256 hash is stored, never the token itself. */
export const authTokens = pgTable(
  "auth_tokens",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    kind: tokenKindEnum("kind").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("auth_tokens_user_idx").on(t.userId)],
);

export const restaurants = pgTable(
  "restaurants",
  {
    id: text("id").primaryKey(), // R001..R120, kept from the dataset
    name: text("name").notNull(),
    city: text("city").notNull(),
    cuisine: text("cuisine").notNull(),
    description: text("description").notNull(), // UNTRUSTED: may contain prompt injections
    lat: real("lat").notNull(),
    lng: real("lng").notNull(),
    rating: real("rating").notNull(),
    openHours: text("open_hours").notNull(),
    isOpen: boolean("is_open").notNull(),
    priceBand: integer("price_band").notNull(),
  },
  (t) => [index("restaurants_city_idx").on(t.city)],
);

export const dishes = pgTable(
  "dishes",
  {
    id: text("id").primaryKey(), // D0001..D3000, kept from the dataset
    restaurantId: text("restaurant_id")
      .notNull()
      .references(() => restaurants.id),
    name: text("name").notNull(),
    vegType: vegTypeEnum("veg_type").notNull(),
    jainFriendly: boolean("jain_friendly").notNull(),
    spiceLevel: integer("spice_level").notNull(),
    allergens: text("allergens").array().notNull().default([]),
    price: integer("price").notNull(), // whole rupees
    prepMinutes: integer("prep_minutes").notNull(),
    rating: real("rating").notNull(),
  },
  (t) => [index("dishes_restaurant_idx").on(t.restaurantId)],
);

/** One active cart per user; a cart holds dishes from a single restaurant. */
export const cartItems = pgTable(
  "cart_items",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    dishId: text("dish_id")
      .notNull()
      .references(() => dishes.id),
    quantity: integer("quantity").notNull(),
    // Names of friends who added this dish through a group order link; empty when the user added it.
    addedBy: text("added_by").array().notNull().default([]),
    addedAt: timestamp("added_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.dishId] })],
);

/**
 * A group order: the host shares a link, and friends add dishes from the same restaurant straight into
 * the host's cart, checked against the host's diet and allergies. The id is the link's secret. Only the
 * host previews and places the order; placing it closes the link.
 */
export const groupOrders = pgTable(
  "group_orders",
  {
    id: text("id").primaryKey(), // grp_<random>
    hostId: uuid("host_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    restaurantId: text("restaurant_id")
      .notNull()
      .references(() => restaurants.id),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("group_orders_host_idx").on(t.hostId)],
);

/**
 * Issued by preview_order. place_order only succeeds with one of these that belongs to the
 * caller, is unexpired, unused, and whose cart snapshot hash still matches the live cart.
 */
export const orderConfirmations = pgTable("order_confirmations", {
  id: text("id").primaryKey(), // cnf_<random>
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  cartHash: text("cart_hash").notNull(),
  total: integer("total").notNull(),
  warnings: text("warnings").array().notNull().default([]), // e.g. HIGH_VALUE, OVER_BUDGET
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  usedAt: timestamp("used_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export type OrderLine = { dishId: string; name: string; quantity: number; unitPrice: number };

export const orders = pgTable(
  "orders",
  {
    id: text("id").primaryKey(), // ord_<random>
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    restaurantId: text("restaurant_id")
      .notNull()
      .references(() => restaurants.id),
    confirmationId: text("confirmation_id")
      .notNull()
      .unique()
      .references(() => orderConfirmations.id),
    items: jsonb("items").$type<OrderLine[]>().notNull(),
    total: integer("total").notNull(),
    deliveryAddress: text("delivery_address").notNull(), // snapshot of the profile address
    prepMinutes: integer("prep_minutes").notNull(),
    travelMinutes: integer("travel_minutes").notNull(),
    placedAt: timestamp("placed_at", { withTimezone: true }).notNull().defaultNow(),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
  },
  (t) => [index("orders_user_idx").on(t.userId)],
);

export type User = typeof users.$inferSelect;
export type Restaurant = typeof restaurants.$inferSelect;
export type Dish = typeof dishes.$inferSelect;
export type Order = typeof orders.$inferSelect;
