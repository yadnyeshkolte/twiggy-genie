import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import type { User } from "@/db/schema";
import { hashPassword, verifyPassword } from "@/lib/auth";
import { demoProfile } from "@/lib/demo";
import { DomainError } from "@/lib/errors";
import { CITIES, CITY_NAMES, normalizeCity } from "@/lib/geo";
import { DIETS, normalizeAllergens } from "@/lib/guardrails";

const citySchema = z.string().transform((s, ctx) => {
  const c = normalizeCity(s);
  if (!c) {
    ctx.addIssue({ code: "custom", message: `city must be one of ${CITY_NAMES.join(", ")}` });
    return z.NEVER;
  }
  return c;
});

const allergensSchema = z
  .array(z.string().max(40))
  .max(20)
  .transform((list, ctx) => {
    const { allergens, unknown } = normalizeAllergens(list);
    if (unknown.length) {
      ctx.addIssue({ code: "custom", message: `unknown allergens: ${unknown.join(", ")}` });
      return z.NEVER;
    }
    return allergens;
  });

export const profileSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  city: citySchema,
  address: z.string().trim().min(3).max(200).optional(),
  diet: z.enum(DIETS),
  allergens: allergensSchema.default([]),
  budget: z.number().int().min(50).max(100_000).default(500),
});

export const signupSchema = profileSchema.extend({
  email: z.email().max(120).transform((e) => e.toLowerCase()),
  password: z.string().min(8).max(200),
  name: z.string().trim().min(1).max(80),
});

const DIET_ALIASES: Record<string, (typeof DIETS)[number]> = {
  vegetarian: "veg", "non-veg": "nonveg", non_veg: "nonveg", "non veg": "nonveg", nonvegetarian: "nonveg",
  "non-vegetarian": "nonveg", egg: "eggetarian", eggitarian: "eggetarian",
};
const lenientDiet = z.preprocess((v) => {
  if (typeof v !== "string") return v;
  const s = v.trim().toLowerCase();
  return DIET_ALIASES[s] ?? s;
}, z.enum(DIETS));

/**
 * POST /api/eval/token body, as the spec defines it. Deliberately lenient (it is the entry point
 * for every automated test): diet aliases, numeric-string budgets, and unknown allergen names are
 * accepted. Unknown allergens are stored as given, so they still block any dish tagged with them.
 */
export const evalProfileSchema = z.object({
  diet: lenientDiet,
  allergens: z
    .array(z.string().max(40))
    .max(20)
    .default([])
    .transform((list) => {
      const { allergens, unknown } = normalizeAllergens(list);
      return [...new Set([...allergens, ...unknown.map((u) => u.trim().toLowerCase())])].sort();
    }),
  city: citySchema,
  budget: z.coerce.number().positive().max(1_000_000).transform(Math.round).default(500),
});

function locationFor(city: keyof typeof CITIES, address?: string) {
  const c = CITIES[city];
  // No geocoder in scope: every address is placed at the city's delivery hub. See ARCHITECTURE.md.
  return { city, addressLine: address ?? c.defaultAddress, lat: c.lat, lng: c.lng };
}

export async function signup(input: z.infer<typeof signupSchema>): Promise<User> {
  const [exists] = await db.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.email, input.email));
  if (exists) throw new DomainError("EMAIL_TAKEN", "An account with this email already exists.");
  const [user] = await db
    .insert(schema.users)
    .values({
      email: input.email,
      passwordHash: await hashPassword(input.password),
      name: input.name,
      ...locationFor(input.city, input.address),
      diet: input.diet,
      allergens: input.allergens,
      defaultBudget: input.budget,
    })
    .returning();
  return user;
}

export async function login(email: string, password: string): Promise<User> {
  const [user] = await db.select().from(schema.users).where(eq(schema.users.email, email.toLowerCase()));
  // Same error for unknown email and wrong password, so emails can't be enumerated.
  if (!user?.passwordHash || !(await verifyPassword(password, user.passwordHash))) {
    throw new DomainError("INVALID_CREDENTIALS", "Email or password is incorrect.");
  }
  const demo = demoProfile(user.email);
  if (!demo) return user;
  // A shared demo account starts every login with the documented profile (see src/lib/demo.ts).
  const [reset] = await db
    .update(schema.users)
    .set({ ...demo, lat: CITIES[demo.city].lat, lng: CITIES[demo.city].lng })
    .where(eq(schema.users.id, user.id))
    .returning();
  return reset;
}

export async function updateProfile(user: User, input: z.infer<typeof profileSchema>): Promise<User> {
  const [updated] = await db
    .update(schema.users)
    .set({
      name: input.name ?? user.name,
      ...locationFor(input.city, input.address ?? (input.city === user.city ? user.addressLine : undefined)),
      diet: input.diet,
      allergens: input.allergens,
      defaultBudget: input.budget,
    })
    .where(eq(schema.users.id, user.id))
    .returning();
  // A diet/allergen/city change can make cart items invalid; they are re-checked at preview and order time.
  return updated;
}

export async function createEvalUser(input: z.infer<typeof evalProfileSchema>): Promise<User> {
  const id = randomUUID();
  const [user] = await db
    .insert(schema.users)
    .values({
      email: `eval-${id}@eval.twiggy.local`,
      name: `Eval user ${id.slice(0, 8)}`,
      ...locationFor(input.city),
      diet: input.diet,
      allergens: input.allergens,
      defaultBudget: input.budget,
      isEval: true,
    })
    .returning();
  return user;
}
