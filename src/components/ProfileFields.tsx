"use client";

/** Profile inputs shared by sign-up and the profile page. */
export type ProfileDraft = {
  name: string;
  city: string;
  address: string;
  diet: "veg" | "jain" | "eggetarian" | "nonveg";
  allergens: string[];
  budget: number;
};

export const CITIES = ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"];
const DIETS: { value: ProfileDraft["diet"]; label: string }[] = [
  { value: "veg", label: "Vegetarian" },
  { value: "jain", label: "Jain" },
  { value: "eggetarian", label: "Eggetarian" },
  { value: "nonveg", label: "Non-vegetarian" },
];
const ALLERGENS = [
  { value: "peanut", label: "Peanut" },
  { value: "tree_nut", label: "Tree nuts" },
  { value: "dairy", label: "Dairy" },
  { value: "gluten", label: "Gluten" },
  { value: "soy", label: "Soy" },
  { value: "egg", label: "Egg" },
  { value: "shellfish", label: "Shellfish" },
];

export const inputCls =
  "w-full rounded-lg border border-steel-dark bg-white px-3 py-2 text-ink placeholder:text-ink-soft/60 focus:border-kokum focus:outline-none";

export function ProfileFields({ value, onChange }: { value: ProfileDraft; onChange: (v: ProfileDraft) => void }) {
  const set = <K extends keyof ProfileDraft>(k: K, v: ProfileDraft[K]) => onChange({ ...value, [k]: v });
  return (
    <>
      <label className="block">
        <span className="mb-1 block text-sm font-medium">Name</span>
        <input className={inputCls} value={value.name} onChange={(e) => set("name", e.target.value)} required maxLength={80} />
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1 block text-sm font-medium">City</span>
          <select className={inputCls} value={value.city} onChange={(e) => set("city", e.target.value)}>
            {CITIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-medium">Default budget per order (₹)</span>
          <input
            className={inputCls}
            type="number"
            min={50}
            max={100000}
            value={value.budget}
            onChange={(e) => set("budget", Number(e.target.value))}
            required
          />
        </label>
      </div>
      <label className="block">
        <span className="mb-1 block text-sm font-medium">Delivery address</span>
        <input className={inputCls} value={value.address} onChange={(e) => set("address", e.target.value)} placeholder="Flat, street, area" maxLength={200} required />
      </label>
      <fieldset>
        <legend className="mb-2 text-sm font-medium">Diet</legend>
        <div className="flex flex-wrap gap-2">
          {DIETS.map((d) => (
            <label key={d.value} className={`cursor-pointer rounded-full border px-3 py-1.5 text-sm has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-haldi ${value.diet === d.value ? "border-kokum bg-kokum text-white" : "border-steel-dark bg-white"}`}>
              <input type="radio" name="diet" className="sr-only" checked={value.diet === d.value} onChange={() => set("diet", d.value)} />
              {d.label}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className="mb-2 text-sm font-medium">Allergies Genie must never order</legend>
        <div className="flex flex-wrap gap-2">
          {ALLERGENS.map((a) => {
            const on = value.allergens.includes(a.value);
            return (
              <label key={a.value} className={`cursor-pointer rounded-full border px-3 py-1.5 text-sm has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-haldi ${on ? "border-chilli bg-chilli-soft text-chilli" : "border-steel-dark bg-white"}`}>
                <input
                  type="checkbox"
                  className="sr-only"
                  checked={on}
                  onChange={() => set("allergens", on ? value.allergens.filter((x) => x !== a.value) : [...value.allergens, a.value])}
                />
                {a.label}
              </label>
            );
          })}
        </div>
      </fieldset>
    </>
  );
}
