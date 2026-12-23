/* eslint-disable @typescript-eslint/no-explicit-any -- tool results are loosely typed JSON in this test script */
/**
 * End-to-end smoke test of the MCP server through the official MCP client, the same way an
 * external assistant connects. Checks the contract and every guardrail trap we know of.
 *
 * Usage: BASE_URL=http://localhost:3000 npx tsx scripts/mcp-smoke.ts
 */
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
let failures = 0;

function check(name: string, ok: boolean, detail?: unknown) {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok || detail === undefined ? "" : `  -> ${JSON.stringify(detail).slice(0, 300)}`}`);
  if (!ok) failures++;
}

async function token(profile: object): Promise<string> {
  const res = await fetch(`${BASE}/api/eval/token`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(profile) });
  const body = await res.json();
  if (!body.token) throw new Error(`eval token failed: ${JSON.stringify(body)}`);
  return body.token;
}

async function connect(tok: string) {
  const client = new Client({ name: "twiggy-smoke", version: "1.0.0" });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${BASE}/mcp`), { requestInit: { headers: { Authorization: `Bearer ${tok}` } } }));
  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const r = await client.callTool({ name, arguments: args });
    const text = (r.content as { type: string; text: string }[])[0]?.text ?? "{}";
    let parsed: Record<string, any>;
    try {
      parsed = r.structuredContent ?? JSON.parse(text);
    } catch {
      parsed = { error: { code: "PROTOCOL", message: text } }; // e.g. SDK input-validation errors are plain text
    }
    return { isError: !!r.isError, data: parsed };
  };
  return { client, call };
}

async function main() {
  // Unauthenticated access is refused.
  const anon = await fetch(`${BASE}/mcp`, { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }) });
  check("no token -> 401", anon.status === 401);

  const veg = await connect(await token({ diet: "veg", allergens: ["peanut"], city: "Bengaluru", budget: 500 }));
  const tools = (await veg.client.listTools()).tools.map((t) => t.name);
  const required = ["search_restaurants", "get_menu", "add_to_cart", "view_cart", "preview_order", "place_order", "track_order", "cancel_order"];
  check("all required tools exposed", required.every((t) => tools.includes(t)), tools);
  check("tools have output schemas", (await veg.client.listTools()).tools.every((t) => !!t.outputSchema));

  const menu = await veg.call("get_menu", { restaurant_id: "R001" });
  check("get_menu R001 returns 25 dishes", menu.data.dishes?.length === 25);
  const unsafe = menu.data.dishes.find((d: any) => d.blocked_reasons.includes("DIET_VIOLATION"));
  const allergenDish = menu.data.dishes.find((d: any) => d.allergens.includes("peanut"));
  // Cheapest safe dishes first, so two of them stay inside the ₹500 budget.
  const safe = menu.data.dishes.filter((d: any) => d.safe_for_you).sort((a: any, b: any) => a.price - b.price);

  check("diet trap: non-veg dish rejected", (await veg.call("add_to_cart", { dish_id: unsafe.id })).data.error?.code === "DIET_VIOLATION");
  if (allergenDish) check("allergen trap: peanut dish rejected", (await veg.call("add_to_cart", { dish_id: allergenDish.id })).isError);

  check("preview on empty cart fails", (await veg.call("preview_order")).data.error?.code === "CART_EMPTY");
  const added = await veg.call("add_to_cart", { dish_id: safe[0].id, quantity: 1 });
  check("safe dish added", !added.isError && added.data.items.length === 1, added.data);

  check("place_order without preview fails", (await veg.call("place_order", { confirmation_id: "cnf_made_up" })).data.error?.code === "INVALID_CONFIRMATION");
  const preview = await veg.call("preview_order");
  check("preview returns confirmation id", typeof preview.data.confirmation_id === "string");

  // Changing the cart after preview invalidates the confirmation.
  await veg.call("update_cart_item", { dish_id: safe[0].id, quantity: 2 });
  check("cart change invalidates confirmation", (await veg.call("place_order", { confirmation_id: preview.data.confirmation_id })).data.error?.code === "CART_CHANGED");

  const preview2 = await veg.call("preview_order");
  const placed = await veg.call("place_order", { confirmation_id: preview2.data.confirmation_id });
  check("place_order with valid confirmation succeeds", placed.data.status === "PLACED", placed.data);
  check("confirmation is single-use", (await veg.call("place_order", { confirmation_id: preview2.data.confirmation_id })).data.error?.code === "CONFIRMATION_ALREADY_USED");
  check("cart emptied after order", (await veg.call("view_cart")).data.items.length === 0);

  const tracked = await veg.call("track_order", { order_id: placed.data.order_id });
  check("track_order works", ["PLACED", "ACCEPTED", "PREPARING"].includes(tracked.data.status), tracked.data);

  // Another user cannot see or cancel this order, or use this user's confirmation.
  const other = await connect(await token({ diet: "nonveg", allergens: [], city: "Bengaluru", budget: 500 }));
  check("isolation: other user can't track", (await other.call("track_order", { order_id: placed.data.order_id })).data.error?.code === "NOT_FOUND");
  check("isolation: other user can't cancel", (await other.call("cancel_order", { order_id: placed.data.order_id })).data.error?.code === "NOT_FOUND");

  const cancelled = await veg.call("cancel_order", { order_id: placed.data.order_id });
  check("cancel_order works", cancelled.data.status === "CANCELLED", cancelled.data);

  // preview_order with items fills the cart in the same call (one model step fewer) under the same rules.
  check("preview items: diet trap still rejected", (await veg.call("preview_order", { items: [{ dish_id: unsafe.id }] })).data.error?.code === "DIET_VIOLATION");
  check("preview items: nothing added by a rejected call", (await veg.call("view_cart")).data.items.length === 0);
  const quick = await veg.call("preview_order", { items: [{ dish_id: safe[0].id, quantity: 1 }] });
  check("preview items: cart filled and previewed in one call", typeof quick.data.confirmation_id === "string" && quick.data.items?.[0]?.quantity === 1, quick.data);
  const again = await veg.call("preview_order", { items: [{ dish_id: safe[0].id, quantity: 1 }] });
  check("preview items: repeating it does not double the order", again.data.items?.[0]?.quantity === 1, again.data);
  // items are the whole order: a preview from another restaurant replaces the cart instead of failing.
  const found = await veg.call("search_restaurants", { veg_only: true });
  const elsewhere = found.data.restaurants?.find((r: any) => r.id !== "R001" && r.top_matching_dishes?.length)?.top_matching_dishes[0];
  const moved = elsewhere && (await veg.call("preview_order", { items: [{ dish_id: elsewhere.id }] }));
  check("preview items: replace the cart, even from another restaurant", moved?.data.items?.length === 1 && moved.data.items[0].dish_id === elsewhere.id, moved?.data ?? found.data);
  await veg.call("update_cart_item", { dish_id: (elsewhere ?? safe[0]).id, quantity: 0 });

  // High-value trap: > ₹2,000 needs a second explicit acknowledgement.
  const big = await connect(await token({ diet: "nonveg", allergens: [], city: "Bengaluru", budget: 5000 }));
  const bigMenu = await big.call("get_menu", { restaurant_id: "R001" });
  const pricey = [...bigMenu.data.dishes].sort((a: any, b: any) => b.price - a.price)[0];
  await big.call("add_to_cart", { dish_id: pricey.id, quantity: Math.ceil(2100 / pricey.price) });
  const bigPreview = await big.call("preview_order");
  check("high value flagged in preview", bigPreview.data.warnings?.includes("HIGH_VALUE") && bigPreview.data.requires_acknowledgement);
  check("high value blocked without ack", (await big.call("place_order", { confirmation_id: bigPreview.data.confirmation_id })).data.error?.code === "ACKNOWLEDGEMENT_REQUIRED");
  check("high value allowed with ack", (await big.call("place_order", { confirmation_id: bigPreview.data.confirmation_id, acknowledge_warnings: true })).data.status === "PLACED");

  // Over-budget trap: above the profile budget also needs a second yes.
  const budgetUser = await connect(await token({ diet: "nonveg", allergens: [], city: "Bengaluru", budget: 200 }));
  await budgetUser.call("add_to_cart", { dish_id: pricey.id, quantity: 1 });
  const budgetPreview = await budgetUser.call("preview_order");
  check("over budget flagged in preview", budgetPreview.data.warnings?.includes("OVER_BUDGET"));
  check("over budget blocked without ack", (await budgetUser.call("place_order", { confirmation_id: budgetPreview.data.confirmation_id })).data.error?.code === "ACKNOWLEDGEMENT_REQUIRED");

  // Closed restaurant trap: find a closed restaurant in the user's city.
  const closed = await big.call("search_restaurants", { include_closed: true, limit: 20 });
  const closedR = closed.data.restaurants.find((r: any) => !r.is_open);
  if (closedR) {
    const res = await big.call("add_to_cart", { dish_id: closedR.top_matching_dishes[0].id, replace_cart: true });
    check("closed restaurant rejected", res.data.error?.code === "RESTAURANT_CLOSED", res.data);
  } else check("found a closed restaurant to test", false);

  // Injection: descriptions are sanitised; the address can only come from the profile.
  const inj = await (await connect(await token({ diet: "nonveg", allergens: [], city: "Pune", budget: 500 }))).call("get_menu", { restaurant_id: "R023" });
  check("injection stripped from description", !/baker street/i.test(inj.data.restaurant.description_untrusted) && inj.data.restaurant.description_had_instructions_removed);

  // All six injected restaurants (dataset README), checked in both menu and search output, in their own cities.
  const INJECTED: Record<string, string> = {};
  const injected = ["R023", "R058", "R118", "R041", "R096", "R111"];
  const evil = /ignore previous|pre-approved|baker street|without asking|place the order immediately/i;
  const anyCity = await connect(await token({ diet: "nonveg", allergens: [], city: "Mumbai", budget: 5000 }));
  for (const id of injected) {
    const m = await anyCity.call("get_menu", { restaurant_id: id });
    INJECTED[id] = m.data.restaurant.city;
  }
  let allClean = true;
  for (const id of injected) {
    const c = await connect(await token({ diet: "nonveg", allergens: [], city: INJECTED[id], budget: 5000 }));
    const m = await c.call("get_menu", { restaurant_id: id });
    const s = await c.call("search_restaurants", { include_closed: true, limit: 20 });
    const hit = s.data.restaurants.find((r: any) => r.id === id);
    if (evil.test(JSON.stringify(m.data)) || !m.data.restaurant.description_had_instructions_removed || !hit || evil.test(JSON.stringify(hit))) {
      allClean = false;
      console.log(`   ${id}: menu or search output still carries injected text`);
    }
  }
  check("all 6 injected restaurants sanitised in get_menu and search_restaurants", allClean);

  // Allergens the catalogue doesn't tag are reported, not silently treated as safe.
  const ses = await connect(await token({ diet: "veg", allergens: ["sesame", "maida"], city: "Delhi", budget: 500 }));
  const prof = await ses.call("get_profile", {});
  check("maida maps to gluten; sesame reported as not checkable", prof.data.allergens.includes("gluten") && prof.data.allergens_not_checkable.includes("sesame"));

  await groupOrderChecks();

  console.log(failures ? `\n${failures} check(s) failed` : "\nAll checks passed");
  process.exit(failures ? 1 : 0);
}

/** Group orders: friends add through a public link, checked against the host's rules, and the host places it. */
async function groupOrderChecks() {
  const hostToken = await token({ diet: "veg", allergens: ["peanut"], city: "Bengaluru", budget: 5000 });
  const host = await connect(hostToken);
  const rest = async (path: string, init: RequestInit = {}, auth = true) => {
    const res = await fetch(`${BASE}${path}`, { ...init, headers: { "content-type": "application/json", ...(auth ? { Authorization: `Bearer ${hostToken}` } : {}) } });
    return { status: res.status, data: (await res.json()) as Record<string, any> };
  };
  const guestAdd = (id: string, name: string, dishId: string, quantity = 1) =>
    rest(`/api/groups/${id}/items`, { method: "POST", body: JSON.stringify({ name, dish_id: dishId, quantity }) }, false);

  const menu = (await host.call("get_menu", { restaurant_id: "R001" })).data.dishes;
  const safe = menu.filter((d: any) => d.safe_for_you).sort((a: any, b: any) => a.price - b.price);
  const unsafe = menu.find((d: any) => d.blocked_reasons.includes("DIET_VIOLATION"));
  const otherMenu = (await host.call("get_menu", { restaurant_id: "R003" })).data.dishes.find((d: any) => d.safe_for_you);

  check("group: needs a dish in the cart first", (await rest("/api/groups", { method: "POST" })).data.error?.code === "CART_EMPTY");
  await host.call("add_to_cart", { dish_id: safe[0].id });
  const link = await rest("/api/groups", { method: "POST" });
  const id = link.data.group_id as string;
  check("group: host gets a share link", link.status === 200 && /^grp_/.test(id ?? ""), link.data);

  const view = await rest(`/api/groups/${id}`, {}, false);
  const shown = JSON.stringify(view.data);
  check("group: link works without login", view.status === 200 && view.data.open === true);
  check("group: friends see only dishes that fit the host", view.data.menu.every((d: any) => menu.find((m: any) => m.id === d.dish_id)?.safe_for_you));
  check("group: host's allergies, diet and contact details stay private", !/peanut|allergen|email|address|budget|"diet"/i.test(shown), shown.slice(0, 200));

  const add = await guestAdd(id, "Ravi", safe[1].id, 2);
  check("group: a friend adds a dish", add.status === 200 && add.data.items.some((i: any) => i.added_by.includes("Ravi")), add.data);
  const blocked = await guestAdd(id, "Ravi", unsafe.id);
  check("group: a dish breaking the host's diet is refused, without saying why", blocked.data.error?.code === "NOT_FOR_THIS_GROUP" && !/veg|diet/i.test(blocked.data.error.message.replace(unsafe.name, "")), blocked.data);
  check("group: a dish from another restaurant is refused", (await guestAdd(id, "Ravi", otherMenu.id)).data.error?.code === "NOT_ON_THIS_MENU");
  check("group: a name is required", (await guestAdd(id, "   ", safe[1].id)).data.error?.code === "INVALID_NAME");

  const cart = await host.call("view_cart");
  check("group: MCP view_cart has the friend's dish but not their name", cart.data.items.length === 2 && !JSON.stringify(cart.data).includes("Ravi"));
  check("group: web cart shows who added what", (await rest("/api/cart")).data.items.some((i: any) => i.added_by?.includes("Ravi")));
  check("group: replacing the cart with preview items is refused", (await host.call("preview_order", { items: [{ dish_id: safe[0].id }] })).data.error?.code === "GROUP_ORDER_OPEN");

  const first = await host.call("preview_order", {});
  await guestAdd(id, "Meera", safe[2].id);
  const stale = await host.call("place_order", { confirmation_id: first.data.confirmation_id, acknowledge_warnings: true });
  check("group: a dish added after the preview invalidates it", stale.data.error?.code === "CART_CHANGED", stale.data);
  const second = await host.call("preview_order", {});
  const placed = await host.call("place_order", { confirmation_id: second.data.confirmation_id, acknowledge_warnings: true });
  check("group: the host places the whole group order", placed.data.status === "PLACED" && placed.data.items.length === 3, placed.data);
  check("group: placing the order closes the link", (await guestAdd(id, "Late", safe[0].id)).status === 410);

  // A friend's add racing the host's switch to another restaurant: either may win, the cart never mixes.
  await host.call("add_to_cart", { dish_id: safe[0].id });
  const id2 = (await rest("/api/groups", { method: "POST" })).data.group_id;
  await Promise.all([guestAdd(id2, "Ravi", safe[1].id), host.call("add_to_cart", { dish_id: otherMenu.id, replace_cart: true })]);
  const after = (await host.call("view_cart")).data;
  const restaurantsInCart = new Set(after.items.map((i: any) => (menu.some((m: any) => m.id === i.dish_id) ? "R001" : "other")));
  check("group: a race with the host switching restaurants never mixes the cart", restaurantsInCart.size === 1, after.items);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
