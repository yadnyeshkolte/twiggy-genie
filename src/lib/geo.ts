/** The six Twiggy cities, with the default delivery point used when a user has no pinned address. */
export const CITIES = {
  Bengaluru: { lat: 12.9716, lng: 77.5946, defaultAddress: "MG Road, Bengaluru" },
  Mumbai: { lat: 19.076, lng: 72.8777, defaultAddress: "Dadar West, Mumbai" },
  Delhi: { lat: 28.6139, lng: 77.209, defaultAddress: "Connaught Place, New Delhi" },
  Hyderabad: { lat: 17.385, lng: 78.4867, defaultAddress: "Abids, Hyderabad" },
  Chennai: { lat: 13.0827, lng: 80.2707, defaultAddress: "Egmore, Chennai" },
  Pune: { lat: 18.5204, lng: 73.8567, defaultAddress: "Shivajinagar, Pune" },
} as const;

export type City = keyof typeof CITIES;
export const CITY_NAMES = Object.keys(CITIES) as City[];

/** Case-insensitive city lookup that also accepts common alternate spellings. */
export function normalizeCity(input: string): City | null {
  const s = input.trim().toLowerCase();
  const aliases: Record<string, City> = { bangalore: "Bengaluru", bombay: "Mumbai", "new delhi": "Delhi" };
  if (aliases[s]) return aliases[s];
  return CITY_NAMES.find((c) => c.toLowerCase() === s) ?? null;
}

export function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

/** Rider assumptions: 5 minutes to pick up, then 25 km/h average city speed. */
export const PICKUP_MINUTES = 5;
export const RIDER_KMPH = 25;

export function travelMinutes(from: { lat: number; lng: number }, to: { lat: number; lng: number }): number {
  return Math.ceil(PICKUP_MINUTES + (haversineKm(from, to) / RIDER_KMPH) * 60);
}

/** Delivery ETA = prep time + distance-based travel time (as specified in the brief). */
export function deliveryEta(prepMinutes: number, travel: number): number {
  return prepMinutes + travel;
}

/** "12 Brigade Road" + Bengaluru -> "12 Brigade Road, Bengaluru"; doesn't repeat a city already in the address. */
export function fullAddress(addressLine: string, city: string): string {
  return addressLine.toLowerCase().includes(city.toLowerCase()) ? addressLine : `${addressLine}, ${city}`;
}
