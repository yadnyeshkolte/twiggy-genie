"use client";

export type ApiError = { code: string; message: string };

/** fetch wrapper for our JSON API: throws { code, message } on non-2xx. */
export async function api<T>(path: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: { ...(init?.json !== undefined ? { "content-type": "application/json" } : {}), ...init?.headers },
    body: init?.json !== undefined ? JSON.stringify(init.json) : init?.body,
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw (body.error ?? { code: "HTTP_" + res.status, message: "Request failed." }) as ApiError;
  return body as T;
}

export type Profile = {
  id: string;
  email: string;
  name: string;
  city: string;
  address: string;
  diet: "veg" | "jain" | "eggetarian" | "nonveg";
  allergens: string[];
  default_budget: number;
};

export type CartItem = {
  dish_id: string;
  name: string;
  quantity: number;
  unit_price: number;
  line_total: number;
  veg_type: string;
  spice_level: number;
  allergens: string[];
  problems: string[];
  added_by?: string[]; // friends who added it through a group order link
};

export type GroupLink = { group_id: string; path: string; expires_at: string };

export type Cart = {
  restaurant: { id: string; name: string; is_open: boolean } | null;
  items: CartItem[];
  item_count: number;
  total: number;
  eta_minutes: number | null;
  budget: number;
  warnings: string[];
  group?: GroupLink | null; // an open group order link for this cart
};

export type Order = {
  order_id: string;
  restaurant_name?: string;
  items: { dish_id: string; name: string; quantity: number; unit_price: number }[];
  total: number;
  delivery_address: string;
  placed_at: string;
  eta_minutes: number;
  status: "PLACED" | "ACCEPTED" | "PREPARING" | "OUT_FOR_DELIVERY" | "DELIVERED" | "CANCELLED";
  timeline: { status: string; at: string }[];
  estimated_delivery_at: string | null;
  can_cancel: boolean;
};

export const rupees = (n: number) => `₹${n.toLocaleString("en-IN")}`;

export const DIET_LABEL: Record<Profile["diet"], string> = {
  veg: "Vegetarian",
  jain: "Jain",
  eggetarian: "Eggetarian",
  nonveg: "Non-vegetarian",
};
