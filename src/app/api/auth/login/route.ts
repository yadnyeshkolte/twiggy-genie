import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, readJson } from "@/lib/api";
import { SESSION_COOKIE, issueToken, publicUser, sessionCookie } from "@/lib/auth";
import { login } from "@/services/users";

const body = z.object({ email: z.string().max(120), password: z.string().max(200) });

export async function POST(req: Request) {
  try {
    const { email, password } = body.parse(await readJson(req));
    const user = await login(email, password);
    const res = NextResponse.json({ user: publicUser(user) });
    res.cookies.set(SESSION_COOKIE, await issueToken(user.id, "web"), sessionCookie);
    return res;
  } catch (e) {
    return errorResponse(e);
  }
}
