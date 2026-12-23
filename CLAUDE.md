@AGENTS.md

# Twiggy Genie: rules for working in this repo

A solo hackathon entry for AccioJob India AI Open Round 2 (Build track): food ordering from any AI assistant over MCP. One Next.js app holds the Twiggy Commerce API, a remote MCP server at `/mcp`, and the Genie web chat. Read `README.md` for what it does and `ARCHITECTURE.md` for why.

Live: https://twiggy-genie-psi-one.vercel.app (Vercel functions in `sin1`, Neon Postgres in Singapore).

## Hackathon rules (they decide the score)

- **Submission:** the real deadline is **26 Dec 2026**. The live link must work in incognito until 31 Jan.
- **Understand every line:** the author must understand every line shipped, and judges question it in a 20-minute walkthrough. Keep code plain and small, and explain non-obvious choices in a short comment that says *why*.
- **No copied code:** no code copied from other projects or entrants.
- **Commit history:** judges read it.
  - Make small, honest commits with messages that say what changed and why.
  - Spread real work across the days; never backdate or squash history.
  - Commit and push only when asked.
- **No secrets** in the repo or its history: `.env`, `.env.local` and `.vercel/` are gitignored.
  - Never print a key's value. Check a key by its length only.
  - Push env vars to Vercel without echoing them: `grep ^KEY= .env | cut -d= -f2- | vercel env add KEY production --sensitive`.
- **Public test logins are not secrets:** `demo@twiggy.app` and `demo-nonveg@twiggy.app`, password `twiggy-demo-2026`, are public test logins, listed in the README on purpose.
- **AI usage log:** every day's AI-assisted work gets a row in the README's *AI usage log*, saying what was checked or changed by hand.

## Contract (must not change)

- `POST /api/eval/token` with `{"diet","allergens","city","budget"}` returns `{"token"}`. It stays lenient about input.
- MCP tool names, exactly: `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`. The extra tools (`get_profile`, `update_cart_item`) are allowed.
- `place_order` only works with a valid, unexpired, unused `confirmation_id` from `preview_order` for the exact current cart.

## Where rules live

- **Guardrails go in code, in `src/services/*` and `src/lib/guardrails.ts`, never only in the prompt.** They must hold for any MCP client, not just Genie. This covers:
  - diet and allergens;
  - closed restaurants;
  - the confirmation gate;
  - the ₹2,000 second "yes";
  - the saved budget (`OVER_BUDGET`);
  - a price limit stated in chat (`spending_limit` leading to `OVER_YOUR_LIMIT`; Genie's wrapper reads the figure from the user's own words and the model cannot raise or drop it: `statedSpendingLimit` and `effectiveSpendingLimit` in `src/agent/policy.ts`).
- Restaurant descriptions are untrusted (6 contain prompt injections). They reach the model only as `description_untrusted` after `sanitizeDescription`, and are never used as instructions.
- The prompt (`src/agent/genie.ts`) handles behaviour: one clarifying question when the request is vague, preview then wait for "yes", a short style.
- **Tool inputs:** optional fields use `.nullish()`, and nulls are dropped before the services see them (gpt-oss on Groq sends `null`).
- **Tool outputs:** keep them compact, because the free tiers have small token budgets.
- **Model calls per turn:** each tool call costs one more model call, and the tightest free limit is 15 requests a minute. Keep an order to search, `preview_order` with `items`, reply. Don't add steps to the prompt without a reason.
- When a rule changes, update the unit tests and `ARCHITECTURE.md` in the same commit.

## Models and quotas

- **Model chain:** `gemini-3.5-flash-lite`, `gemini-3.1-flash-lite`, `gemini-3.1-flash-lite-preview`, then Groq `openai/gpt-oss-120b`, `openai/gpt-oss-20b` (`src/agent/models.ts`, overridable with `GENIE_GEMINI_MODELS` / `GENIE_GROQ_MODELS`). Ids are pinned for reproducible evals. Probe a model with a real two-turn order before adding it.
- **Resting:** a model out of daily quota is skipped for 15 min, an overloaded one for 30 s (`restAfterFailure`, tested in `tests/models.test.ts`). A model that sends nothing for 30 s is cut off, rests like an overloaded one, and the next model answers (`FIRST_EVENT_TIMEOUT_MS`).
- **Vercel AI Gateway** is an opt-in last tier (`GENIE_GATEWAY_MODELS`). Its $5/month free credit needs a card on the Vercel account; without one every call is refused with `customer_verification_required`. Neon's AI Gateway (env vars from the Neon integration) needs a paid Neon plan.
- **Gemini free tier:** **counted per model per day, per Google project** (free tier, per AI Studio on 23 Dec: 500/day and 15/min each for 3.5 and 3.1 Flash-Lite; the Google AI Pro trial adds no API quota or credit). Gemma 4 allows 14,400/day but returned "high demand" on every probe, so it is not in the chain. A full 40-intent eval uses about 340 model calls. Don't run the eval or live checks casually, and never while anything else is using the same key.
- **Groq free tier:** 100 requests a day and 8,000 tokens a minute per model; refuses any single request over 8,000 tokens, so it cannot serve long turns.
- **When Genie fails:** read the real error first. The chat route's `onError` and `scripts/genie-live-check.ts` print it.
- **Cost figures** are estimates at the list prices in `PRICING_USD_PER_M`. Say so wherever they are quoted.

## Checks before committing

```bash
npm run typecheck && npm run lint && npm test          # types, lint, unit tests (guardrails, ETA, sanitiser, gate)
npx tsx scripts/genie-mock-check.ts                     # agent wiring with a mock LLM, no key or quota needed
npm run build
npx next start -p 3100 & BASE_URL=http://localhost:3100 npx tsx scripts/mcp-smoke.ts   # end-to-end over MCP
```

- **Local database:** docker container `twiggy-pg` on port 54329 (`npm run db:push && npm run db:seed`).
- **Neon:** this network blocks port 5432, so migrate and seed Neon with `scripts/neon-migrate.ts` and `SEED_OVER_WEBSOCKET=1 npm run db:seed`, using the unpooled URL from `vercel env pull`.
- **Live eval:** `BASE_URL=https://twiggy-genie-psi-one.vercel.app EVAL_DELAY_MS=6000 npm run eval`. Immutable deployment URLs sit behind Vercel auth, so use the public alias.
- **UI changes:** follow *Responsive design rules* below.

## Responsive design rules

- Always write CSS/Tailwind mobile-first: default styles are for mobile, then `md:` and `lg:` for desktop.
- After any UI change, use Playwright MCP to open the dev server (`npm run dev`), resize the viewport to **375x812** (mobile) and **1440x900** (desktop), and take screenshots.
  - Before finishing, check both sizes for horizontal overflow and broken layout.
  - For overflow, `document.documentElement.scrollWidth > document.documentElement.clientWidth` must be false.

## Design system (keep it consistent)

The idea: an Indian restaurant bill. Genie's preview is a printed receipt with a green **"Checked for you"** stamp listing the rules the server checked.

- **Colours** (Tailwind tokens in `src/app/globals.css`):
  - kokum `#7a1f4c` (brand) and kokum-dark `#5c1539`;
  - haldi `#e8a90c` (focus, accents);
  - pudina `#2e7d5b` (safe, stamp);
  - chilli `#b3261e` (errors, refused);
  - ink `#1f1a24`, steel `#e1e6e9`, page `#eef1f3`.
- **Type:**
  - Yatra One (`font-display`) for headings;
  - Figtree for body text;
  - Anek Latin at width 90 (`font-print`) for printed figures, bills and timestamps.
- **Components:** reuse `.bill` (perforated paper), `.leader` (dotted leaders), `<Stamp>` and `<DietMark>`.
- **Background:** the page is a block-printed tablecloth (`public/cloth.svg`, drawn by `body::before`). A dark panel takes `.cloth` with haldi ink (`[--cloth-ink:var(--color-haldi)] [--cloth-strength:0.12]`). Text and bills sit on it as they are; don't add a second pattern.
- **Motion:** one orchestrated moment only, the landing replay. Respect reduced motion; don't add entrance animations elsewhere.
- **Copy:**
  - plain words, sentence case;
  - name the action on buttons ("Yes, place order");
  - errors say what happened and what to do;
  - no all-caps eyebrow labels.
- **Global CSS** goes inside `@layer base`, or it will override Tailwind utilities.

## Next.js 16 specifics

`error.tsx` receives `{ error, retry }`. Typed routes use `RouteContext` and `LayoutProps`. Check `node_modules/next/dist/docs/` before using any Next API from memory.
