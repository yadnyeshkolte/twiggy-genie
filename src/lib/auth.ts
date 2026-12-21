import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { and, eq, gt } from "drizzle-orm";
import { cookies } from "next/headers";
import { db, schema } from "@/db";
import type { User } from "@/db/schema";
import { unenforceableAllergens } from "./guardrails";

const scrypt = promisify(scryptCb) as (pw: string, salt: Buffer, keylen: number) => Promise<Buffer>;

export const SESSION_COOKIE = "tg_session";
export const sessionCookie = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge: 7 * 24 * 3600,
};
const DAY_MS = 24 * 60 * 60 * 1000;
const TOKEN_TTL_MS = { web: 7 * DAY_MS, mcp: 90 * DAY_MS, eval: 30 * DAY_MS } as const;
export type TokenKind = keyof typeof TOKEN_TTL_MS;

/** Format: scrypt$<salt b64>$<hash b64>. scrypt is memory-hard and built into Node, so no native deps. */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await scrypt(password, salt, 64);
  return `scrypt$${salt.toString("base64")}$${hash.toString("base64")}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [algo, saltB64, hashB64] = stored.split("$");
  if (algo !== "scrypt" || !saltB64 || !hashB64) return false;
  const expected = Buffer.from(hashB64, "base64");
  const actual = await scrypt(password, Buffer.from(saltB64, "base64"), expected.length);
  return timingSafeEqual(actual, expected);
}

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

/** Issue a new opaque token. The raw value is returned once and only its hash is stored. */
export async function issueToken(userId: string, kind: TokenKind): Promise<string> {
  const token = `tg_${kind}_${randomBytes(32).toString("base64url")}`;
  await db.insert(schema.authTokens).values({
    userId,
    tokenHash: sha256(token),
    kind,
    expiresAt: new Date(Date.now() + TOKEN_TTL_MS[kind]),
  });
  return token;
}

export async function userFromToken(token: string | null | undefined): Promise<User | null> {
  if (!token) return null;
  const rows = await db
    .select({ user: schema.users })
    .from(schema.authTokens)
    .innerJoin(schema.users, eq(schema.users.id, schema.authTokens.userId))
    .where(and(eq(schema.authTokens.tokenHash, sha256(token)), gt(schema.authTokens.expiresAt, new Date())))
    .limit(1);
  return rows[0]?.user ?? null;
}

export async function revokeToken(token: string): Promise<void> {
  await db.delete(schema.authTokens).where(eq(schema.authTokens.tokenHash, sha256(token)));
}

export function bearerToken(req: Request): string | null {
  const h = req.headers.get("authorization");
  const m = h?.match(/^Bearer\s+(.+)$/i);
  return m ? m[1].trim() : null;
}

/** Resolve the caller from a Bearer header (MCP / API clients) or the web session cookie. */
export async function getUser(req?: Request): Promise<User | null> {
  const fromHeader = req ? bearerToken(req) : null;
  if (fromHeader) return userFromToken(fromHeader);
  const jar = await cookies();
  return userFromToken(jar.get(SESSION_COOKIE)?.value);
}

/** Never send the password hash to clients. */
export function publicUser(u: User) {
  return {
    id: u.id,
    email: u.email,
    name: u.name,
    city: u.city,
    address: u.addressLine,
    diet: u.diet,
    allergens: u.allergens,
    // stored but not tagged in the catalogue: dishes cannot be checked for these, so say so instead of implying "safe"
    allergens_not_checkable: unenforceableAllergens(u.allergens),
    default_budget: u.defaultBudget,
  };
}
