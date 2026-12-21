import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { bearerToken, userFromToken } from "@/lib/auth";
import { createTwiggyMcpServer } from "@/mcp/server";

/**
 * Remote MCP endpoint (Streamable HTTP), stateless: every request carries its own bearer token,
 * so it scales on serverless without sticky sessions.
 */
async function handle(req: Request): Promise<Response> {
  const user = await userFromToken(bearerToken(req));
  if (!user) {
    return Response.json(
      { jsonrpc: "2.0", error: { code: -32001, message: "Unauthorized: send Authorization: Bearer <token>. Get one from POST /api/eval/token or the Genie profile page." }, id: null },
      { status: 401, headers: { "WWW-Authenticate": 'Bearer realm="twiggy"' } },
    );
  }
  const server = createTwiggyMcpServer(user);
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await server.connect(transport);
  return transport.handleRequest(req);
}

export const POST = handle;

// Stateless server: no standalone SSE stream and no sessions to delete.
const methodNotAllowed = () =>
  Response.json({ jsonrpc: "2.0", error: { code: -32000, message: "Method not allowed. Use POST." }, id: null }, { status: 405, headers: { Allow: "POST" } });
export const GET = methodNotAllowed;
export const DELETE = methodNotAllowed;
