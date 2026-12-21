# Twiggy Genie

Order food from any AI assistant over MCP. Three pieces in one Next.js app:

1. **Twiggy Commerce API**: restaurants, menus, carts, orders and an order-status simulator, seeded from the provided dataset (ids kept: `R001`, `D0001`, ...).
2. **Twiggy MCP server**: remote Streamable HTTP endpoint at **`/mcp`**, authenticated per user with a bearer token.
3. **Genie**: Twiggy's own web agent, using the same MCP tools *(in progress)*.

> Status: work in progress during the India AI Open Round 2 build window (21–26 Dec 2026).

## Get a test token (for automated tests and MCP clients)

```bash
curl -X POST https://<live-url>/api/eval/token \
  -H 'content-type: application/json' \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
# -> {"token":"tg_eval_..."}
```

Each call creates a fresh user with that profile. Use the token as `Authorization: Bearer <token>` on `/mcp`.
`diet` is one of `veg | jain | eggetarian | nonveg`. `city` is one of Bengaluru, Mumbai, Delhi, Hyderabad, Chennai, Pune.
Logged-in web users can also mint a personal MCP token with `POST /api/me/mcp-token`.

### Connect an MCP client

- **MCP Inspector**: `npx @modelcontextprotocol/inspector`, transport *Streamable HTTP*, URL `https://<live-url>/mcp`, header `Authorization: Bearer <token>`.
- **Cursor** (`~/.cursor/mcp.json`):
  ```json
  { "mcpServers": { "twiggy": { "url": "https://<live-url>/mcp", "headers": { "Authorization": "Bearer <token>" } } } }
  ```
- **Claude Desktop** (`claude_desktop_config.json`, through the `mcp-remote` bridge):
  ```json
  { "mcpServers": { "twiggy": { "command": "npx", "args": ["mcp-remote", "https://<live-url>/mcp", "--header", "Authorization: Bearer <token>"] } } }
  ```

## MCP tools

| Tool | What it does |
|---|---|
| `search_restaurants` | City-scoped search with filters (query, cuisine, veg, price, rating, ETA, spice). Returns only dishes safe for the user, plus what was filtered out and why. |
| `get_menu` | Full menu; each dish has `safe_for_you` and `blocked_reasons`. |
| `add_to_cart` | Rejects diet violations, allergen conflicts, closed restaurants, out-of-city restaurants. |
| `view_cart` | Items, total, ETA, warnings (`HIGH_VALUE` > ₹2,000, `OVER_BUDGET`). |
| `preview_order` | Returns a `confirmation_id` (10 min, single use, bound to this exact cart). |
| `place_order` | Requires that `confirmation_id`; warnings need `acknowledge_warnings=true`. |
| `track_order` | PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED. |
| `cancel_order` | Allowed until the order is out for delivery. |
| `get_profile`, `update_cart_item` | Extra helpers: user constraints; set quantity / remove (for "make it two", swaps). |

## Local setup

```bash
cp .env.example .env              # fill in API keys
docker run -d --name twiggy-pg -e POSTGRES_PASSWORD=twiggy -e POSTGRES_DB=twiggy -p 54329:5432 postgres:17-alpine
npm install
npm run db:push && npm run db:seed
npm run dev
npm test                                              # unit tests (guardrails, ETA, simulator)
BASE_URL=http://localhost:3000 npx tsx scripts/mcp-smoke.ts   # end-to-end MCP checks
```

## AI usage log

| Date | Tool | Used for | What I checked / changed myself |
|---|---|---|---|
| 21 Dec | Claude Code | Reading the brief and dataset; scaffolding; schema, services, MCP server, smoke test | Verified dataset tagging (egg/prawn/paneer allergens), found the 6 injected restaurants and 9 closed ones; decided guardrails live in services, not prompts; smoke test caught that over-budget orders need a second yes, which I kept as intended behaviour. |
| 21 Dec | Claude Code (review) | Review of search robustness and the eval-token contract | Ran the intents' literal text through search: natural-language words ("light jain lunch") matched nothing, and "chinese" in Hyderabad silently returned other food. Changed search to ignore non-catalogue words, detect cuisines, and return an honest hint; made `/api/eval/token` lenient. Fixed a build bug where my try/catch swallowed Next's prerender bail-out. |
