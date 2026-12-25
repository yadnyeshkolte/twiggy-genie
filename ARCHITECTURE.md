# Twiggy Genie: architecture

One Next.js app on Vercel serves three things from the same code and database:

1. **Twiggy Commerce API**: restaurants, menus, cart, a two-step order (preview, then place), and an order-status simulator.
2. **A remote MCP server** at `/mcp` (Streamable HTTP, stateless), authenticated per user with a bearer token.
3. **Genie**, a chat agent in the web app that uses those same MCP tools.

The design rule is that **every safety rule lives in the commerce services, below the MCP tools**. Genie, Claude Desktop, Cursor or a hidden test client all go through the same tool handlers. A model that misbehaves, or a client with no model at all, still cannot order a dish that breaks the user's diet or allergies, skip the preview, or change the delivery address.

## System diagram

```mermaid
flowchart LR
  subgraph Clients
    W[Genie web app<br/>chat, bill, tracker]
    X[Any MCP client<br/>Claude, Cursor, Inspector,<br/>hidden test harness]
    E[scripts/eval.ts]
  end

  subgraph Vercel["Next.js on Vercel (Node, sin1)"]
    CHAT["/api/chat<br/>Genie agent<br/>(AI SDK streamText)"]
    GATE["Confirmation gate<br/>(agent/policy.ts)"]
    MCPR["/mcp<br/>Streamable HTTP, stateless"]
    MCPS["McpServer per request<br/>10 typed tools, user in closure"]
    REST["/api/* REST<br/>cart, orders, profile, SSE"]
    SVC["Services<br/>catalog, cart, orders, users"]
    GR["Guardrails<br/>diet, allergens, closed,<br/>delivery area, warnings,<br/>injection sanitiser"]
    SIM["Order simulator<br/>status = f(placed_at, time)"]
  end

  LLM1[(Gemini Flash-Lite<br/>3 models, separate daily quotas)]
  LLM2[(Groq gpt-oss-120b, then gpt-oss-20b<br/>last resort)]
  DB[(Postgres<br/>Neon, Singapore)]

  W -- cookie --> CHAT
  W -- cookie --> REST
  E -- eval bearer token --> CHAT
  X -- bearer token --> MCPR
  CHAT --> LLM1
  CHAT -. 429 / 5xx .-> LLM2
  CHAT -- in-process MCP client --> GATE --> MCPS
  MCPR --> MCPS
  MCPS --> SVC
  REST --> SVC
  SVC --> GR
  SVC --> SIM
  SVC --> DB
```

Genie does not call the services directly. It opens an in-process MCP client (`InMemoryTransport`) to the same `createTwiggyMcpServer(user)` that `/mcp` serves, so the web app exercises exactly the tool surface that external assistants and the hidden tests use.

## Ordering flow and where each rule is enforced

```mermaid
sequenceDiagram
  participant U as User
  participant A as Assistant (Genie or any MCP client)
  participant T as Twiggy tools
  participant D as Postgres

  U->>A: "something spicy under ₹300, no peanuts"
  A->>T: search_restaurants(min_spice 3, max_price 300)
  T-->>A: only open restaurants, unsafe dishes filtered out and counted
  A->>T: preview_order(items [D2114], spending_limit 300)
  T->>T: diet, allergen, open, delivery-area check (same as add_to_cart)
  T->>D: confirmation cnf_… = (user, SHA-256 of cart, total, warnings, expires +10 min)
  T-->>A: bill, ETA, warnings, confirmation_id
  A-->>U: shows the bill and asks
  U->>A: "yes"
  A->>T: place_order(cnf_…)
  T->>D: SELECT … FOR UPDATE, check owner, unused, unexpired, cart hash unchanged,<br/>acknowledgement if warnings, re-check every dish rule
  T->>D: mark used and insert order (address copied from profile)
  T-->>A: order PLACED with ETA
  U->>A: "where is my order?"
  A->>T: track_order(), or the web app subscribes to SSE
```

| Rule | Enforced in | How |
| --- | --- | --- |
| Never break diet or allergens (M5) | `lib/guardrails.ts` `dishBlocks`, called by `add_to_cart`, `preview_order` and again in `place_order` | Search hides unsafe dishes and reports how many it hid (`filtered_out_for_safety_count`, with up to 5 examples); adding one returns `DIET_VIOLATION` or `ALLERGEN_CONFLICT` |
| Closed restaurants can't take orders (M2) | same | `RESTAURANT_CLOSED` at add, preview and place |
| `place_order` needs a valid, unexpired id (M3) | `services/orders.ts` | Bound to the user and the exact cart (hash), 10-minute TTL, single use under a row lock |
| Ask again above ₹2,000 (M5) | `preview_order` warnings, `place_order` | `HIGH_VALUE` (and `OVER_BUDGET`, `OVER_YOUR_LIMIT`) need `acknowledge_warnings: true`, which the agent may set only after a second yes |
| Always preview and wait for "yes" (M4) | `agent/policy.ts` (Genie) and `place_order` (everyone) | Genie's gate also requires the preview to come from an earlier turn and the latest user message to be an explicit yes, so a model can't preview and place in one breath |
| Ignore injected restaurant text (M5) | `sanitizeDescription`, the order schema | Instruction-like sentences are removed from descriptions and flagged; the delivery address is never a tool input, only the profile's |
| Friends in a group order follow the host's rules | `services/groups.ts` `addGuestDish` | Each add goes through the host's `assertDishAllowed`, must come from the group's restaurant, and is refused once the link is closed or expired. Refusals don't say why, so the link never reveals the host's allergies |
| Per-user auth (M3) | `lib/auth.ts`, every service query | Opaque tokens stored as SHA-256; every cart, confirmation and order query filters by `user_id` |

## Data model

```mermaid
erDiagram
  users ||--o{ auth_tokens : has
  users ||--o{ cart_items : has
  users ||--o{ order_confirmations : has
  users ||--o{ orders : places
  restaurants ||--o{ dishes : serves
  restaurants ||--o{ orders : receives
  dishes ||--o{ cart_items : "in"
  users ||--o{ group_orders : hosts
  restaurants ||--o{ group_orders : "for"
  order_confirmations ||--o| orders : "used by"

  users {
    uuid id PK
    text email UK
    text password_hash "null for eval users"
    text city
    text address_line
    real lat
    real lng
    enum diet "veg, jain, eggetarian, nonveg"
    text_arr allergens "dataset tags"
    int default_budget
    bool is_eval
  }
  auth_tokens {
    uuid id PK
    uuid user_id FK
    text token_hash UK "SHA-256, raw token never stored"
    enum kind "web, mcp, eval"
    timestamptz expires_at
  }
  restaurants {
    text id PK "R001-R120 from the dataset"
    text city
    text cuisine
    text description "UNTRUSTED"
    real lat
    real lng
    bool is_open
    int price_band
  }
  dishes {
    text id PK "D0001-D3000"
    text restaurant_id FK
    enum veg_type "veg, egg, nonveg"
    bool jain_friendly
    int spice_level
    text_arr allergens
    int price "whole rupees"
    int prep_minutes
  }
  cart_items {
    uuid user_id PK
    text dish_id PK
    int quantity
    text_arr added_by "friends' names, empty if the user added it"
  }
  group_orders {
    text id PK "grp_..., the share link's secret"
    uuid host_id FK
    text restaurant_id FK
    timestamptz expires_at "3 hours"
    timestamptz closed_at "set when the order is placed"
  }
  order_confirmations {
    text id PK "cnf_..."
    uuid user_id FK
    text cart_hash
    int total
    text_arr warnings
    timestamptz expires_at
    timestamptz used_at
  }
  orders {
    text id PK "ord_..."
    uuid user_id FK
    text restaurant_id FK
    text confirmation_id FK,UK
    jsonb items "name and price snapshot"
    int total
    text delivery_address "copied from profile"
    int prep_minutes
    int travel_minutes
    timestamptz placed_at
    timestamptz cancelled_at
  }
```

Order status is not stored. It is derived from `placed_at`, the prep and travel minutes, and `SIM_SPEED` (10× by default): PLACED, then ACCEPTED at 1 simulated minute, PREPARING at 2, OUT_FOR_DELIVERY at 2 + prep, DELIVERED at 2 + prep + travel. Only cancellation is written. The timeline is consistent no matter who reads it or when, and no background job is needed. Vercel functions can't run one cheaply anyway.

ETA = the dish's prep minutes (the slowest item in the cart) + travel minutes, where travel = ceil(5 + km / 25 km/h × 60) over the haversine distance from the restaurant to the user's location.

## Trade-offs

- **Ask or act is decided in the prompt, not in code.** Genie asks one question, ending in "?", only when the message names no dish, ingredient, cuisine, craving, meal, occasion or diet need, or refers to a cart that is empty. Otherwise it searches and previews the best match. It is a judgement about wording, so code can't make it well. And nothing unsafe can follow a wrong call either way, because ordering still needs a preview and a "yes". Weaker models still sometimes offer two or three dishes first (`eval/recheck-run3-ask-or-act.md`), which costs a turn but never an unchecked order.
- **One Vercel deploy instead of Workers + Pages.** The MCP SDK, Postgres driver and agent loop need Node APIs and more than the 10 ms CPU limit on Cloudflare's free tier. A single deploy also means one URL to keep alive until 31 Jan.
- **Stateless MCP (no sessions).** A fresh `McpServer` per request with the authenticated user in its closure. It scales on serverless and needs no sticky sessions, at the cost of no server-initiated notifications. Live tracking uses SSE in the web app and `track_order` over MCP instead.
- **Guardrails in services, not in the prompt.** The prompt explains the rules so Genie behaves well, but nothing depends on the model obeying it. A raw MCP client calling `place_order` directly gets exactly the same checks.
- **Two-step order with a cart-bound confirmation.** Stricter than a boolean `confirm` flag: an id from an old preview stops working as soon as the cart changes, expires after 10 minutes, and works once. The cost is one extra tool call per order.
- **`OVER_BUDGET` also needs a second confirmation.** The spec only requires this above ₹2,000. Going over the user's own budget is the "budget trap" in the dataset (`max_total`), so the same mechanism applies. `preview_order.next_step`, the error and the tool schema all say how to proceed, so any client can complete such an order once the user agrees.
- **`preview_order` can fill the cart itself.** Its optional `items` puts dishes in the cart and previews in one call. Free tiers count requests per minute (15 for each Gemini model), and every tool call costs the agent one more model call, so an order turn went from 5 model calls to 3 (search, preview, reply; 28k to 12k input tokens in the live check). `items` is the whole order: every dish is checked first (a rejected call changes nothing), then the cart is replaced and each dish goes through `addToCart`, so every guardrail still applies. A retried preview cannot double the order, and after a bill comes back `OVER_YOUR_LIMIT` the model can switch restaurants; the first version merged into the cart, which left the over-limit dish behind and blocked every later preview (eval run 2, intent 15). `add_to_cart` stays for clients that prefer the step-by-step flow.
- **A price limit stated in the chat is checked in code too.** "Under ₹150" lives in the conversation, not the profile, so `preview_order` takes an optional `spending_limit`; a total above it returns `OVER_YOUR_LIMIT` and blocks `place_order` like the other warnings. The first eval run found this gap: after a "you choose", a turn served partly by the fallback model ordered a ₹272 dosa for "a dessert under 150". The second run found the next one: the model chooses the number, and after `OVER_YOUR_LIMIT` at ₹150 it previewed again with 300, which made the same bill look fine. A recheck then showed the model can also never pass the limit at all. So Genie's tool wrapper owns the number (`agent/policy.ts`): it reads the limit from the user's own words (`statedSpendingLimit`: "under 150", "below ₹350", "up to 1,500", "150 ke andar", ignoring "within 30 minutes"), falls back to the last limit it applied, and the model may lower it but not raise or drop it unless the user's latest message names the new figure (`effectiveSpendingLimit`). A limit belongs to one order: once an order is placed, the next request in the same chat starts without one (`startingSpendingLimit`). Going over is still possible, with the warning and a second yes. Other MCP clients pass the limit themselves; the server cannot see their chat.
- **Unsafe dishes are filtered out of search and counted.** Genie can say "I hid 4 dishes with peanuts" without ever showing them as options. `get_menu` still shows the full menu, with `safe_for_you` and a reason per dish.
- **Allergens the data doesn't tag** (e.g. sesame) are stored and reported as `allergens_not_checkable` rather than rejected or silently treated as safe.
- **Addresses sit at the city's reference point.** There is no geocoder: the address text is kept for the order, and distance uses the city's coordinates (restaurants are 1.3 to 12 km from it). This is good enough for ETAs and avoids a paid API.
- **`is_open` is authoritative; `open_hours` is informational.** The dataset's `is_open` flag is what decides whether a restaurant can take orders, so behaviour is reproducible for graders regardless of the time of day.
- **Cancellation only before pickup.** Allowed while PLACED, ACCEPTED or PREPARING; refused once OUT_FOR_DELIVERY.
- **Free-tier LLMs with fallback.** Three Gemini Flash-Lite models first (Google counts free requests per model per day, so each is its own allowance), then two Groq models, if a call fails before streaming starts or its stream opens with an error. A model that sends nothing within 30 seconds is cut off through its own abort signal and the next one is asked; before this, a silent model held the request until Vercel's 300-second limit and the user got no reply (eval run 2, intent 4). A model out of daily quota rests for 15 minutes and an overloaded or silent one for 30 seconds, so later steps skip it instead of failing on it first every time; the rests are in memory per server instance, which is enough because a new instance relearns them with one failed call. Vercel AI Gateway can be added as a last tier with one env var. If all of them are rate-limited, the wrapper waits out the advertised delay (at most 8 s) once and tries again. Groq rejects any request above 8,000 tokens on the free tier, so search results are kept compact (5 restaurants and 3 dishes by default). Every call records which model served it, so eval cost and latency are attributed correctly. Cost is reported at list price even when the free tier makes it ₹0.

- **Group orders write into the host's cart, not a separate basket.** The host's bill, preview, confirmation gate and order stay exactly as they are, so a group order is checked by the same code as any other order. Friends need no account: the unguessable link is the key. The cost is that the host's cart is now written by several people. Every cart write takes a lock on the host's user row (`lockCart`), and `place_order` checks the cart hash, places the order, clears the cart and closes the link under that one lock. So a dish added mid-order waits and goes into the next cart, instead of being cleared without being ordered, and a dish added after the preview makes the old confirmation fail with `CART_CHANGED`. `preview_order` with `items` replaces the cart, so it is refused with `GROUP_ORDER_OPEN` while friends' dishes are in it; the error tells the model to use `add_to_cart` or `update_cart_item` instead.
- **Friends' names never reach a model.** They are free text from a public page, so `view_cart` over MCP leaves out `added_by`; only the web app's cart route (`cartForWeb`) shows them. Names are limited to letters, digits and simple punctuation, up to 30 characters.

## Security notes

- Tokens: `tg_<kind>_<32 random bytes>`; only the SHA-256 is stored. MCP tokens last 90 days, eval tokens 30, web sessions 7 (httpOnly, SameSite=Lax cookie).
- Passwords: scrypt with a per-user salt, constant-time compare; one error message for a wrong email or password.
- `/api/chat` drops client-supplied `system` messages; the profile in the prompt comes from the database.
- Restaurant descriptions are returned as `description_untrusted`, with instruction-like sentences removed and `description_had_instructions_removed` set, and the prompt tells the model to treat them as data.
- No secrets in the repo: `.env*` is ignored apart from `.env.example`.
