import { NextResponse, connection } from "next/server";
import { ZodError } from "zod";
import type { User } from "@/db/schema";
import { getUser } from "./auth";
import { DomainError } from "./errors";

const STATUS: Record<string, number> = {
  UNAUTHORIZED: 401,
  INVALID_CREDENTIALS: 401,
  NOT_FOUND: 404,
  NOT_IN_CART: 404,
  EMAIL_TAKEN: 409,
  CART_CHANGED: 409,
  CART_HAS_OTHER_RESTAURANT: 409,
  CONFIRMATION_ALREADY_USED: 409,
  GROUP_ORDER_OPEN: 409,
  GROUP_CART_MOVED: 409,
  GROUP_CLOSED: 410,
  GENIE_UNAVAILABLE: 503,
};

export function errorResponse(e: unknown) {
  if (e instanceof DomainError) {
    return NextResponse.json({ error: { code: e.code, message: e.message, ...e.details } }, { status: STATUS[e.code] ?? 422 });
  }
  if (e instanceof ZodError) {
    return NextResponse.json(
      { error: { code: "INVALID_INPUT", message: e.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`).join("; ") } },
      { status: 400 },
    );
  }
  if (e instanceof SyntaxError) {
    return NextResponse.json({ error: { code: "INVALID_INPUT", message: "Body must be valid JSON." } }, { status: 400 });
  }
  console.error(e);
  return NextResponse.json({ error: { code: "INTERNAL", message: "Something went wrong." } }, { status: 500 });
}

/** Wrap a route anyone may call (a group order link): no login, the same JSON errors. */
export function publicRoute<C>(fn: (req: Request, ctx: C) => Promise<unknown>) {
  return async (req: Request, ctx: C) => {
    await connection();
    try {
      return NextResponse.json(await fn(req, ctx));
    } catch (e) {
      return errorResponse(e);
    }
  };
}

/** Wrap a route body: resolves the caller (Bearer token or session cookie) and maps errors to JSON. */
export function withUser<C>(fn: (user: User, req: Request, ctx: C) => Promise<unknown>) {
  return async (req: Request, ctx: C) => {
    // Per-user data is never prerendered. Must run outside try/catch so Next's bail-out signal isn't swallowed.
    await connection();
    try {
      const user = await getUser(req);
      if (!user) throw new DomainError("UNAUTHORIZED", "Log in or send a valid Bearer token.");
      const result = await fn(user, req, ctx);
      return result instanceof Response ? result : NextResponse.json(result);
    } catch (e) {
      return errorResponse(e);
    }
  };
}

export async function readJson(req: Request): Promise<unknown> {
  const text = await req.text();
  return text ? JSON.parse(text) : {};
}
