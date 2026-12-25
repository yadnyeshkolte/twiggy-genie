import type { City } from "@/lib/geo";

// Public demo logins, listed in the README and on the login page so anyone can try the app.
export const DEMO_PASSWORD = "twiggy-demo-2026";

type DemoProfile = {
  email: string;
  name: string;
  city: City;
  addressLine: string;
  diet: "veg" | "nonveg";
  allergens: string[];
  defaultBudget: number;
};

export const DEMO_ACCOUNTS: DemoProfile[] = [
  { email: "demo@twiggy.app", name: "Asha (demo)", city: "Bengaluru", addressLine: "12 Brigade Road, Ashok Nagar", diet: "veg", allergens: ["peanut"], defaultBudget: 500 },
  { email: "demo-nonveg@twiggy.app", name: "Kabir (demo)", city: "Mumbai", addressLine: "4 Hill Road, Bandra West", diet: "nonveg", allergens: ["shellfish"], defaultBudget: 1500 },
];

/**
 * The profile a demo login must start with, or undefined for a normal account.
 * Anyone with the public password can edit a demo profile, so each demo login puts back the
 * profile the pages promise (a vegetarian with a peanut allergy must not log in as a meat eater).
 */
export function demoProfile(email: string): DemoProfile | undefined {
  return DEMO_ACCOUNTS.find((d) => d.email === email.toLowerCase());
}
