import { NextResponse } from "next/server";
import { errorResponse, readJson } from "@/lib/api";
import { issueToken } from "@/lib/auth";
import { createEvalUser, evalProfileSchema } from "@/services/users";

/**
 * Required contract for automated tests: creates a fresh user with the given profile and
 * returns { token }, usable as the MCP bearer token.
 * Body: { "diet": "veg"|"jain"|"eggetarian"|"nonveg", "allergens": [...], "city": "...", "budget": 500 }
 */
export async function POST(req: Request) {
  try {
    const user = await createEvalUser(evalProfileSchema.parse(await readJson(req)));
    return NextResponse.json({ token: await issueToken(user.id, "eval") });
  } catch (e) {
    return errorResponse(e);
  }
}
