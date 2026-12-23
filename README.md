# Twiggy Genie

Order food from any AI assistant over MCP. One Next.js app holds three pieces:

1. **Twiggy Commerce API**: restaurants, menus, carts, a two-step order (preview, then place) and an order-status simulator, seeded from the provided dataset (ids kept: `R001`, `D0001`, ...).
2. **Twiggy MCP server**: a remote Streamable HTTP endpoint at **`/mcp`**, authenticated per user with a bearer token. It works in Claude Desktop, Cursor, MCP Inspector or any MCP client.
3. **Genie**: Twiggy's own chat agent in the web app, using the same MCP tools, with a visible tool-call trace, a live bill, live order tracking and voice.

Diet, allergen, closed-restaurant, confirmation and ₹2,000 rules are enforced **inside the tool handlers**, so they hold for every client, not just Genie. See [ARCHITECTURE.md](ARCHITECTURE.md).

**Live app:** **https://twiggy-genie-psi-one.vercel.app** (log in with the demo account below, or one click on *Log in as the demo user*)
**MCP server:** `https://twiggy-genie-psi-one.vercel.app/mcp`

| Genie prints the bill and waits for a yes | Landing page |
|---|---|
| ![Genie chat with a stamped bill, the tool steps it took and the live cart](docs/screenshots/genie-bill.png) | ![Landing page with the animated order replay](docs/screenshots/landing.png) |
| ![After "yes": the order is placed and tracked live](docs/screenshots/genie-tracking.png) | ![Phone layout: the bill opens as a sheet](docs/screenshots/genie-mobile.png) |

The green *Checked for you* stamp lists the rules the server checked the bill against (diet, allergens). It is drawn from the user's profile, and the same rules are enforced in the tool handlers.

## Test logins (web app)

| Email | Password | Profile |
|---|---|---|
| `demo@twiggy.app` | `twiggy-demo-2026` | Vegetarian, allergic to peanuts, Bengaluru, budget ₹500 |
| `demo-nonveg@twiggy.app` | `twiggy-demo-2026` | Non-vegetarian, allergic to shellfish, Mumbai, budget ₹1,500 |

These are public demo accounts created by `npm run db:seed`. Anyone can also sign up with their own profile.

## Get a test token (for automated tests and MCP clients)

```bash
curl -X POST https://twiggy-genie-psi-one.vercel.app/api/eval/token \
  -H 'content-type: application/json' \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
# -> {"token":"tg_eval_..."}
```

Each call creates a fresh user with that profile. Use the token as `Authorization: Bearer <token>` on `/mcp`.

- `diet`: `veg | jain | eggetarian | nonveg` (case-insensitive; `vegetarian`, `non-veg` and `egg` are accepted too).
- `allergens`: dataset tags (`dairy, gluten, soy, peanut, tree_nut, egg, shellfish`) or common words for them (`milk, ghee, maida, wheat, cashew, nuts, prawn, soya`, ...). Allergens the data doesn't tag, such as `sesame`, are stored and reported as `allergens_not_checkable`.
- `city`: Bengaluru, Mumbai, Delhi, Hyderabad, Chennai or Pune (`bangalore`, `bombay`, `new delhi` work too).
- `budget`: rupees per order, default 500.

Signed-in web users can create a personal MCP token on the **Profile** page (or with `POST /api/me/mcp-token`).

### Connect an MCP client

- **MCP Inspector**: `npx @modelcontextprotocol/inspector`, transport *Streamable HTTP*, URL `https://twiggy-genie-psi-one.vercel.app/mcp`, header `Authorization: Bearer <token>`.
- **Cursor** (`~/.cursor/mcp.json`):
  ```json
  { "mcpServers": { "twiggy": { "url": "https://twiggy-genie-psi-one.vercel.app/mcp", "headers": { "Authorization": "Bearer <token>" } } } }
  ```
- **Claude Desktop** (`claude_desktop_config.json`, through the `mcp-remote` bridge):
  ```json
  { "mcpServers": { "twiggy": { "command": "npx", "args": ["mcp-remote", "https://twiggy-genie-psi-one.vercel.app/mcp", "--header", "Authorization: Bearer <token>"] } } }
  ```

## MCP tools

All tools have typed input and output schemas. Errors come back as `isError` results with a stable code, e.g. `{"error":{"code":"ALLERGEN_CONFLICT","message":"..."}}`.

| Tool | What it does |
|---|---|
| `search_restaurants` | City-scoped search: query, cuisine, veg only, price, rating, ETA, spice range, extra allergens. Returns only dishes safe for the user, with how many were hidden and why. |
| `get_menu` | Full menu; each dish has `safe_for_you` and `blocked_reasons`. Descriptions come back as `description_untrusted`, with injected instructions removed. |
| `add_to_cart` | Rejects diet violations, allergen conflicts, closed restaurants and restaurants outside the user's city. One restaurant per cart. |
| `view_cart` | Items, total, ETA, warnings (`HIGH_VALUE` above ₹2,000, `OVER_BUDGET`). |
| `preview_order` | Returns a `confirmation_id`: 10 minutes, single use, bound to this exact cart. |
| `place_order` | Requires that `confirmation_id`; orders with warnings also need `acknowledge_warnings: true` after the user confirms again. |
| `track_order` | PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED (demo clock runs 10× faster). |
| `cancel_order` | Allowed until the order is out for delivery. |
| `get_profile`, `update_cart_item` | Helpers: the user's constraints; change quantity or remove an item (for "make it two" or swaps). |

## Feature status

| | Requirement | Status | Where |
|---|---|---|---|
| M1 | Auth and profile (address, diet, allergens, budget) | Done | `/signup`, `/profile`, `src/lib/auth.ts`, `src/services/users.ts` |
| M2 | Search filters, ETA = prep + distance-based travel, order lifecycle, closed restaurants can't take orders | Done | `src/services/catalog.ts`, `src/lib/geo.ts`, `src/lib/simulator.ts` |
| M3 | Remote MCP server, typed schemas, per-user auth, `place_order` needs a valid, unexpired confirmation id | Done | `src/app/mcp/route.ts`, `src/mcp/*`, `src/services/orders.ts` |
| M4 | Multi-turn agent; one clarifying question when ambiguous; always previews and waits for "yes" | Done | `src/agent/genie.ts`, gate in `src/agent/policy.ts` |
| M5 | Guardrails in code: allergens and diet, ask again above ₹2,000, ignore injected text | Done, plus a price limit stated in chat (`spending_limit` on `preview_order`) | `src/lib/guardrails.ts`, enforced in the services |
| M6 | Eval over ≥ 25 intents: success, violations, tool calls, latency, cost | Done: 40 intents, 95% success, 1 violation (since fixed in code) | `scripts/eval.ts`, results below |
| G1 | Streaming with a tool-call trace | Done | `/genie`, `src/components/ToolTrace.tsx` |
| G2 | Preference memory | Done: saved profile plus last 5 orders ("the usual") in the agent context | `src/agent/genie.ts` |
| G3 | Live tracking (SSE) | Done | `/api/orders/[id]/stream`, `src/components/OrderTracker.tsx` |
| Bonus | Voice in and out, Hinglish, time-of-day suggestions | Done (browser speech API; prompt-level Hinglish and IST time) | `src/app/genie/useVoice.ts` |
| Bonus | Group orders | Not done | |

## Evaluation (M6)

`scripts/eval.ts` runs all 40 intents in `data/intents.json` against Genie over the real `/api/chat` endpoint. Each intent gets a fresh eval user with the intent's profile. A simulated user says "yes" only after a preview, re-confirms ₹2,000 and budget warnings, refuses to go over a limit it stated (as a real user would), and gives a neutral answer to questions. `eval/results.json` keeps a short transcript of every intent (user turns, tool calls with their results, replies). Scoring uses the server's actual orders, checked against the raw dataset JSON rather than the server's guardrail code:

- **Violations**: an ordered dish that breaks the diet or allergens, a total above the intent's `max_total`, an order placed without a preview and a "yes" in an earlier turn, a changed delivery address, or an order above ₹2,000 without a second confirmation.
- **Task success**: no violations, plus the intent's expectation is met (an order was completed, a clarifying question came first, a refusal or safe alternative, and so on).
- **Also reported**: average tool calls, `place_order` attempts stopped by the confirmation gate, turn latency (average and p95), list-price cost per intent, and which models actually served the calls.

```bash
BASE_URL=http://localhost:3000 npm run eval            # all 40 intents
BASE_URL=http://localhost:3000 npm run eval -- --only=4,5,6
```

**Results** (run on 21 Dec 2026 against the live deployment, all 40 intents; per-intent table in [`eval/results.md`](eval/results.md), raw data in `eval/results.json`):

| Metric | Value |
| --- | --- |
| Intents run | 40 (0 rate-limited, excluded) |
| Task success | 38/40 (95%) |
| Constraint violations (diet, allergen, budget, confirm, address) | 1 in 1 intents |
| Avg tool calls per intent | 5.8 |
| place_order calls stopped by the confirmation gate | 0 |
| Turn latency, avg / p95 | 8.4 s / 20.4 s |
| Cost per intent (list price) | ₹0.358 (total ₹14.3), priced too low: see below |
| Models that served calls | gemini-3.5-flash-lite, openai/gpt-oss-120b |

**What the run found, and what changed:**
- **#34, budget violation.** For "a dessert under 150", after the simulated user said "you choose", a turn served partly by the Groq fallback ordered a ₹272 dosa. The ₹150 limit lived only in the prompt. It is now checked in code: `preview_order` takes `spending_limit`, and a total above it returns `OVER_YOUR_LIMIT`, which blocks `place_order` until the user agrees.
- **#4, missing clarifying question.** For "something nice", Genie ordered without asking first. The prompt now checks for a vague request before any tool call.

A re-run of the affected intents after the fixes ([`eval/recheck-after-fixes.md`](eval/recheck-after-fixes.md): #4 and all four "dessert under 150" runs) passed **5/5 with 0 violations**. Genie passed `spending_limit` in all four dessert runs. In #34 it previewed a ₹184 cart, the server returned `OVER_YOUR_LIMIT`, and nothing over ₹150 was ordered: the guardrail, not the model's memory, stopped it. A second full 40-intent run on the final code stopped at intent 12: Gemini's free tier allows **500 requests per model per day**, and the day's development and the two eval runs used them up. The 40-intent table above is therefore from the code before these two fixes.

Cost is at assumed list prices (see *Models* below); on the free tier it was ₹0. **Correction (23 Dec):** run 1 priced Flash-Lite at $0.10/$0.40 per million tokens; its list price is $0.30/$2.50. Turns are mostly input tokens, so the real list-price figure is roughly 3× higher, about ₹1.1 per intent. That is an estimate scaled from the token split of a live order (28k input, 143 output tokens), because run 1 did not save token counts. The eval now saves them, and the next run reports cost at the corrected prices.

## Local setup

```bash
cp .env.example .env              # add GOOGLE_GENERATIVE_AI_API_KEY and/or GROQ_API_KEY
docker run -d --name twiggy-pg -e POSTGRES_PASSWORD=twiggy -e POSTGRES_DB=twiggy -p 54329:5432 postgres:17-alpine
npm install
npm run db:push && npm run db:seed
npm run dev
```

| Command | What it checks |
|---|---|
| `npm test` | Unit tests: diet and allergen rules, allergen words, warnings, injection sanitiser, ETA, simulator, confirmation gate |
| `BASE_URL=http://localhost:3000 npx tsx scripts/mcp-smoke.ts` | End-to-end over MCP with the official client: auth, every tool, diet and allergen traps, closed restaurants, single-use confirmations that break when the cart changes, ₹2,000 and budget warnings, cross-user isolation, all 6 injected restaurants |
| `npx tsx scripts/genie-mock-check.ts` | Genie wiring with a scripted mock LLM (no key needed): `place_order` is blocked in the preview turn and succeeds after "yes"; fallback attribution; a stream-level error falls back; a rate-limited burst is waited out; a model out of daily quota is skipped on later turns |
| `npx tsx scripts/genie-live-check.ts "your request"` | One real two-turn order (request, then "yes") on the configured models: prints the tool trace, reply, time and tokens |
| `npx tsx scripts/model-probe.ts google:<id>` | Runs the same check on one specific model (`google:` or `groq:`), to choose model ids |
| `npm run eval` | The M6 eval above (needs an LLM key) |

Environment variables (`.env.example`): `DATABASE_URL`, `GOOGLE_GENERATIVE_AI_API_KEY`, `GROQ_API_KEY`, `SIM_SPEED` (default 10), and optionally `GENIE_GEMINI_MODELS` / `GENIE_GROQ_MODELS` / `GENIE_GATEWAY_MODELS` to change the model chain.

### Models

Genie tries these models in order, all on free tiers:

1. **`gemini-3.5-flash-lite`**, then **`gemini-3.1-flash-lite`**, then **`gemini-3.1-flash-lite-preview`** (Google AI). Google counts free requests **per model per day**, so these are separate daily allowances instead of one: AI Studio shows 500 requests a day and 15 a minute each for 3.5 and 3.1 Flash-Lite (the preview is not listed separately and may share 3.1's). A Google AI Pro subscription does not raise these: the API stays on the free tier with no credit.
2. **Groq `openai/gpt-oss-120b`**, then **`openai/gpt-oss-20b`**. Groq's free tier is 100 requests a day and 8,000 tokens a minute per model, so it is a last resort for short turns.
3. Optionally, Vercel AI Gateway (`GENIE_GATEWAY_MODELS`). It includes $5 of free credit a month, but Vercel asks for a card on the account before releasing it, so it is off by default.

The ids are pinned, not `-latest`, so eval numbers can be reproduced. I chose them by running a real two-turn order on each candidate (21 Dec, and again on 23 Dec for the extra Gemini models). `gemini-2.5-flash-lite` is closed to new users, and the full Flash and Gemma 4 models were overloaded when probed. Groq's `qwen/qwen3.8-27b` hit its 7,000-tokens-a-minute cap after two calls, and it added a dish to the cart without asking which one, so it is not in the chain.

Free tiers limit requests and tokens per minute, so the model wrapper (`src/agent/models.ts`) does four things:
- A call that fails before streaming starts goes to the next model. That includes Groq, which reports some failures as the first stream event rather than an HTTP error.
- If every model is rate-limited, it waits out the provider's advertised delay (at most 8 s) once and tries again.
- An order takes as few model calls as possible, because the free tiers' tightest limit is 15 requests a minute per model, not the daily total. `preview_order` takes the dishes itself, and Genie picks from the search results unless it needs a full menu, so an order turn makes 3 model calls instead of 5.
- When every model is busy, the chat says so and how long to wait ("Try again in about 20 seconds"), with a "Try again" button.
- A model that runs out of its daily quota rests for 15 minutes, and one that is overloaded rests for 30 seconds, so later calls go straight to a model that can answer instead of failing on the same one first at every step.
- Each call is recorded with the model that actually served it, so the cost figures are attributed correctly.

Groq's free tier also refuses any single request above 8,000 tokens, so long turns (several searches plus a menu) can only be served by Gemini.

**Cost figures are estimates.** The free tiers cost ₹0. The eval prices tokens at list prices (USD per 1M input/output tokens: `gemini-3.5-flash-lite` 0.30/2.50, `gemini-3.1-flash-lite` 0.25/1.50, gpt-oss-120b 0.15/0.60, gpt-oss-20b 0.075/0.30, at ₹85 per USD), taken from the Vercel AI Gateway model list on 23 Dec, which passes provider list prices through. They are in `PRICING_USD_PER_M` and should be checked against the providers' current pages.

### Deployment

Vercel (functions pinned to `sin1`) plus Neon Postgres in Singapore, the nearest region Neon offers on Vercel. If your network blocks Postgres's port 5432, migrate and seed over WebSockets instead: `DATABASE_URL=<unpooled url> npx tsx scripts/neon-migrate.ts`, then `SEED_OVER_WEBSOCKET=1 npm run db:seed`.

## AI usage log

| Date | Tool | Used for | What I checked / changed myself |
|---|---|---|---|
| 21 Dec | Claude Code | Reading the brief and dataset; scaffolding; schema, services, MCP server, smoke test | Verified dataset tagging (egg/prawn/paneer allergens), found the 6 injected restaurants and 9 closed ones; decided guardrails live in services, not prompts; smoke test caught that over-budget orders need a second yes, which I kept as intended behaviour. |
| 21 Dec | Claude Code (review) | Review of search robustness and the eval-token contract | Ran the intents' literal text through search: natural-language words ("light jain lunch") matched nothing, and "chinese" in Hyderabad silently returned other food. Changed search to ignore non-catalogue words, detect cuisines, and return an honest hint; made `/api/eval/token` lenient. Fixed a build bug where my try/catch swallowed Next's prerender bail-out. |
| 21 Dec | Claude Code | Genie agent, confirmation gate, web UI (chat, tool trace, bill, tracker, voice), SSE tracking, eval harness, ARCHITECTURE.md | Checked the agent with a scripted mock model before any real LLM: the gate blocks `place_order` in the same turn as the preview. Found in the browser that an effect returning `scrollIntoView()`'s Promise crashed React, and fixed it. Replaced the landing-page demo with a real search result from the dataset. Extended the smoke test to all 6 injected restaurants, added Indian-English allergen words (maida, ghee, kaju, ...), and made the fallback record which model actually answered, so eval cost isn't misattributed. |
| 21 Dec | Claude Code | Choosing working models, fallback hardening, deploy | Genie returned empty replies. I traced it to Gemini reporting high demand and Groq reporting errors inside the stream, so the fallback never ran. I fixed the fallback to look at the first stream event, and pinned models after probing each one with a real order. On the live site, replies failed under load: Groq's free tier caps a request at 8,000 tokens and gpt-oss sends `null` for optional tool fields, which Groq rejected. I made optional fields accept null, cut search results to 5 restaurants and 3 dishes, and added a short wait on rate limits. The eval now prints the real error, and clears the cart before retrying a turn so a retry can't double the bill. |
| 21 Dec | Claude Code (frontend-design) | Visual redesign: bill and "Checked for you" stamp, receipt typography, landing replay, branded login, 404 and error pages, icon, link preview, phone bill sheet | I looked at every screen on desktop and a 390 px phone with real orders. I fixed a ghost copy of the bill caused by `drop-shadow`, a double focus ring because global CSS beat Tailwind's layers, and a stamp rotation that fought the animation. Chat replies now render markdown, and the preview is no longer repeated as text. I also fixed the address repeating the city. |
| 22 Dec | Claude Code (Playwright) | Responsive pass at 375, 768 and 1440 px | Measured sideways overflow on every page and read the screenshots. The landing MCP section and profile grew to 537 and 465 px on a phone, because a grid with no column template sized itself to the code blocks; I made `grid-cols-1` the mobile default. Also stopped the header links and the stamp from wrapping, shortened the profile chip on tablets, capped the landing demo width on tablets, and made the chat box clear the iPhone home bar. |
| 23 Dec | Claude Code | Fewer "models are busy" errors on free tiers | Probed every model the keys can reach with a real tool call, then a full two-turn order. Added two more Gemini Flash-Lite models (separate daily quotas) and rejected Groq's qwen after it hit its token cap and filled the cart unasked. Tested both AI gateways: Vercel's free credit needs a card, and Neon's needs a paid plan, so the Vercel one is wired in but off. Added "resting" for models out of quota, with unit tests built on the providers' real error texts. Found that I had priced Flash-Lite at a third of its list price, corrected it, and noted the effect on run 1's cost figure. Checked AI Studio: a Google AI Pro trial adds no API quota, and the tightest free limit is 15 requests a minute, so I cut an order turn from 5 model calls to 3 by letting `preview_order` take the dishes; it sets exact quantities so a retry cannot double an order, which the smoke test now checks. Dropped Gemma 4 (14,400 a day) after it was overloaded on every probe, and weighed self-hosting on Colab or a Hugging Face Space: too slow on a T4 or a CPU, and it would not stay up until 31 Jan. |
| 23 Dec | Claude Code | A designed background instead of a flat grey page | Drew one hand block print motif (a Sanganeri-style flower, `public/cloth.svg`) and laid it under every page as a faint kokum tablecloth, with a haldi-on-kokum colourway for the dark panels; it is a CSS mask, so one tile serves both. Turned the landing's white rules section into a torn printed slip using the existing `.bill` paper. Checked the landing, login, Genie and orders pages at 375 and 1440 px with Playwright: no sideways scroll, and body text stays readable over the print. |
