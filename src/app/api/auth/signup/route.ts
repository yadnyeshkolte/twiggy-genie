import { NextResponse } from "next/server";
import { errorResponse, readJson } from "@/lib/api";
import { SESSION_COOKIE, issueToken, publicUser, sessionCookie } from "@/lib/auth";
import { signup, signupSchema } from "@/services/users";

export async function POST(req: Request) {
  try {
    const user = await signup(signupSchema.parse(await readJson(req)));
    const res = NextResponse.json({ user: publicUser(user) }, { status: 201 });
    res.cookies.set(SESSION_COOKIE, await issueToken(user.id, "web"), sessionCookie);
    return res;
  } catch (e) {
    return errorResponse(e);
  }
}
