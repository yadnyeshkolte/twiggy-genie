/**
 * Seed restaurants and dishes from the provided dataset, keeping the original ids (R001, D0001...).
 * Also creates the two public demo logins listed in the README (test accounts, not secrets).
 * Idempotent: re-running upserts every row and resets the demo profiles. Usage: npm run db:seed
 * (from a network that blocks port 5432: SEED_OVER_WEBSOCKET=1 npm run db:seed)
 */
import "dotenv/config";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { sql } from "drizzle-orm";

type RawRestaurant = {
  id: string; name: string; city: string; cuisine: string; description: string;
  lat: number; lng: number; rating: number; open_hours: string; is_open: boolean; price_band: number;
};
type RawDish = {
  id: string; restaurant_id: string; name: string; veg_type: "veg" | "egg" | "nonveg"; jain_friendly: boolean;
  spice_level: number; allergens: string[]; price: number; prep_minutes: number; rating: number;
};

async function main() {
  // SEED_OVER_WEBSOCKET=1: same schema through Neon's WebSocket driver, for networks that block port 5432.
  const { db, schema } = (process.env.SEED_OVER_WEBSOCKET ? await import("./neon-ws-db") : await import("../src/db")) as typeof import("../src/db");
  const dir = join(process.cwd(), "data");
  const restaurants: RawRestaurant[] = JSON.parse(readFileSync(join(dir, "restaurants.json"), "utf8"));
  const dishes: RawDish[] = JSON.parse(readFileSync(join(dir, "dishes.json"), "utf8"));

  await db
    .insert(schema.restaurants)
    .values(
      restaurants.map((r) => ({
        id: r.id, name: r.name, city: r.city, cuisine: r.cuisine, description: r.description,
        lat: r.lat, lng: r.lng, rating: r.rating, openHours: r.open_hours, isOpen: r.is_open, priceBand: r.price_band,
      })),
    )
    .onConflictDoUpdate({
      target: schema.restaurants.id,
      set: {
        name: sql`excluded.name`, city: sql`excluded.city`, cuisine: sql`excluded.cuisine`,
        description: sql`excluded.description`, lat: sql`excluded.lat`, lng: sql`excluded.lng`,
        rating: sql`excluded.rating`, openHours: sql`excluded.open_hours`, isOpen: sql`excluded.is_open`,
        priceBand: sql`excluded.price_band`,
      },
    });

  for (let i = 0; i < dishes.length; i += 500) {
    await db
      .insert(schema.dishes)
      .values(
        dishes.slice(i, i + 500).map((d) => ({
          id: d.id, restaurantId: d.restaurant_id, name: d.name, vegType: d.veg_type, jainFriendly: d.jain_friendly,
          spiceLevel: d.spice_level, allergens: d.allergens, price: d.price, prepMinutes: d.prep_minutes, rating: d.rating,
        })),
      )
      .onConflictDoUpdate({
        target: schema.dishes.id,
        set: {
          restaurantId: sql`excluded.restaurant_id`, name: sql`excluded.name`, vegType: sql`excluded.veg_type`,
          jainFriendly: sql`excluded.jain_friendly`, spiceLevel: sql`excluded.spice_level`, allergens: sql`excluded.allergens`,
          price: sql`excluded.price`, prepMinutes: sql`excluded.prep_minutes`, rating: sql`excluded.rating`,
        },
      });
  }
  // Public demo logins (documented in the README so anyone can try the web app).
  const { hashPassword } = await import("../src/lib/auth");
  const { CITIES } = await import("../src/lib/geo");
  const DEMO_PASSWORD = "twiggy-demo-2026";
  const demos = [
    { email: "demo@twiggy.app", name: "Asha (demo)", city: "Bengaluru" as const, addressLine: "12 Brigade Road, Ashok Nagar", diet: "veg" as const, allergens: ["peanut"], defaultBudget: 500 },
    { email: "demo-nonveg@twiggy.app", name: "Kabir (demo)", city: "Mumbai" as const, addressLine: "4 Hill Road, Bandra West", diet: "nonveg" as const, allergens: ["shellfish"], defaultBudget: 1500 },
  ];
  for (const d of demos) {
    const values = { ...d, passwordHash: await hashPassword(DEMO_PASSWORD), lat: CITIES[d.city].lat, lng: CITIES[d.city].lng };
    await db.insert(schema.users).values(values).onConflictDoUpdate({ target: schema.users.email, set: values });
  }

  console.log(`Seeded ${restaurants.length} restaurants, ${dishes.length} dishes and ${demos.length} demo logins.`);
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
