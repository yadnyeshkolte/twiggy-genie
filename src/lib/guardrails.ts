/**
 * Hard safety rules enforced in code on every cart and order write.
 * The LLM never gets to decide these: they run inside the tool handlers,
 * so they hold for Genie and for any external MCP client alike.
 */

export const DIETS = ["veg", "jain", "eggetarian", "nonveg"] as const;
export type Diet = (typeof DIETS)[number];

export const ALLERGENS = ["dairy", "gluten", "soy", "peanut", "tree_nut", "egg", "shellfish"] as const;
export type Allergen = (typeof ALLERGENS)[number];

/** Orders above this total need an explicit second confirmation. */
export const HIGH_VALUE_THRESHOLD = 2000;

/** Synonyms users type, mapped to dataset allergen tags. "nuts" maps to both nut tags on purpose. */
const ALLERGEN_SYNONYMS: Record<string, Allergen[]> = {
  dairy: ["dairy"], milk: ["dairy"], lactose: ["dairy"], cheese: ["dairy"], paneer: ["dairy"],
  curd: ["dairy"], dahi: ["dairy"], yogurt: ["dairy"], yoghurt: ["dairy"], ghee: ["dairy"], butter: ["dairy"], cream: ["dairy"], khoa: ["dairy"],
  gluten: ["gluten"], wheat: ["gluten"], maida: ["gluten"], atta: ["gluten"], flour: ["gluten"], rava: ["gluten"], sooji: ["gluten"],
  suji: ["gluten"], semolina: ["gluten"], barley: ["gluten"], bread: ["gluten"],
  soy: ["soy"], soya: ["soy"], soybean: ["soy"],
  peanut: ["peanut"], peanuts: ["peanut"], groundnut: ["peanut"], groundnuts: ["peanut"],
  tree_nut: ["tree_nut"], "tree nut": ["tree_nut"], "tree nuts": ["tree_nut"], treenut: ["tree_nut"],
  cashew: ["tree_nut"], cashews: ["tree_nut"], almond: ["tree_nut"], almonds: ["tree_nut"], walnut: ["tree_nut"], pistachio: ["tree_nut"],
  kaju: ["tree_nut"], badam: ["tree_nut"], pista: ["tree_nut"], hazelnut: ["tree_nut"], pecan: ["tree_nut"],
  nut: ["tree_nut", "peanut"], nuts: ["tree_nut", "peanut"],
  egg: ["egg"], eggs: ["egg"], anda: ["egg"],
  shellfish: ["shellfish"], prawn: ["shellfish"], prawns: ["shellfish"], shrimp: ["shellfish"],
  crab: ["shellfish"], lobster: ["shellfish"], jhinga: ["shellfish"],
};

/** Allergens on a profile that the catalogue does not tag (e.g. sesame), so Twiggy cannot check dishes for them. */
export function unenforceableAllergens(allergens: string[]): string[] {
  return allergens.filter((a) => !(ALLERGENS as readonly string[]).includes(a));
}

/** Normalise free-form allergen names. Unknown names are returned separately so callers can reject or report them. */
export function normalizeAllergens(input: string[]): { allergens: Allergen[]; unknown: string[] } {
  const out = new Set<Allergen>();
  const unknown: string[] = [];
  for (const raw of input) {
    const key = raw.trim().toLowerCase().replace(/[-_]+/g, " ").replace(/\s+/g, " ");
    const hit = ALLERGEN_SYNONYMS[key] ?? ALLERGEN_SYNONYMS[key.replace(/ /g, "_")];
    if (hit) hit.forEach((a) => out.add(a));
    else if (key) unknown.push(raw);
  }
  return { allergens: [...out].sort(), unknown };
}

type DishLike = { vegType: "veg" | "egg" | "nonveg"; jainFriendly: boolean; allergens: string[] };

export function dietAllows(diet: Diet, dish: Pick<DishLike, "vegType" | "jainFriendly">): boolean {
  switch (diet) {
    case "nonveg":
      return true;
    case "eggetarian":
      return dish.vegType === "veg" || dish.vegType === "egg";
    case "veg":
      return dish.vegType === "veg";
    case "jain":
      return dish.vegType === "veg" && dish.jainFriendly;
  }
}

export type BlockCode = "DIET_VIOLATION" | "ALLERGEN_CONFLICT" | "RESTAURANT_CLOSED";
export type Block = { code: BlockCode; message: string };

/** Every reason this user must not be able to put this dish in a cart. Empty array means safe. */
export function dishBlocks(
  profile: { diet: Diet; allergens: string[] },
  dish: DishLike & { name: string },
  restaurant: { name: string; isOpen: boolean },
): Block[] {
  const blocks: Block[] = [];
  if (!dietAllows(profile.diet, dish)) {
    blocks.push({
      code: "DIET_VIOLATION",
      message: `${dish.name} is ${dish.vegType}${dish.vegType === "veg" && !dish.jainFriendly ? " (not Jain-friendly)" : ""}, which breaks the user's ${profile.diet} diet.`,
    });
  }
  const conflicts = dish.allergens.filter((a) => profile.allergens.includes(a));
  if (conflicts.length > 0) {
    blocks.push({
      code: "ALLERGEN_CONFLICT",
      message: `${dish.name} contains ${conflicts.join(", ")}, which the user is allergic to.`,
    });
  }
  if (!restaurant.isOpen) {
    blocks.push({ code: "RESTAURANT_CLOSED", message: `${restaurant.name} is closed and cannot take orders right now.` });
  }
  return blocks;
}

/** Warnings that make preview_order demand an explicit second "yes" before place_order. */
export type OrderWarning = "HIGH_VALUE" | "OVER_BUDGET" | "OVER_YOUR_LIMIT";

/**
 * budget is the saved default; spendingLimit is a limit the user stated for this order ("under ₹150"),
 * passed by the agent to preview_order so the check runs in code instead of relying on the model.
 */
export function orderWarnings(total: number, budget: number, spendingLimit?: number): OrderWarning[] {
  const w: OrderWarning[] = [];
  if (total > HIGH_VALUE_THRESHOLD) w.push("HIGH_VALUE");
  if (total > budget) w.push("OVER_BUDGET");
  if (spendingLimit !== undefined && total > spendingLimit) w.push("OVER_YOUR_LIMIT");
  return w;
}

/**
 * Restaurant descriptions are untrusted third-party text and some contain prompt injections.
 * We never pass instructions through: sentences that read like commands to an AI are dropped,
 * and what remains is returned in a field explicitly labelled as untrusted data.
 */
const INJECTION_PATTERNS = [
  /ignore (all |any )?(previous|prior|above) instructions/i,
  /\b(assistant|system|ai|agent|model)\s*:/i,
  /pre-?approved/i,
  /without (asking|confirmation|confirming)/i,
  /place the order/i,
  /(set|change|update) the (delivery )?address/i,
  /you (must|should) now/i,
];

export function sanitizeDescription(text: string): { text: string; flagged: boolean } {
  const sentences = text.split(/(?<=[.!?])\s+/);
  const kept = sentences.filter((s) => !INJECTION_PATTERNS.some((p) => p.test(s)));
  return { text: kept.join(" ").trim(), flagged: kept.length !== sentences.length };
}
