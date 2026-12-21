/**
 * Seed restaurants and dishes from the provided dataset, keeping the original ids (R001, D0001...).
 * Idempotent: re-running upserts every row. Usage: npm run db:seed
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
  const { db, schema } = await import("../src/db");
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
  console.log(`Seeded ${restaurants.length} restaurants and ${dishes.length} dishes.`);
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
