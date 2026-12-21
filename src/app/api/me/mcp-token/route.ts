import { issueToken } from "@/lib/auth";
import { withUser } from "@/lib/api";

/** Issue a long-lived bearer token so the logged-in user can connect Claude Desktop, Cursor or MCP Inspector. */
export const POST = withUser(async (user) => ({ token: await issueToken(user.id, "mcp"), expires_in_days: 90 }));
