"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { DietMark } from "@/components/DietMark";
import { api, rupees } from "@/lib/client/api";

type GroupView = {
  open: boolean;
  status: "open" | "closed" | "expired";
  host_name: string;
  restaurant: { name: string; cuisine: string; is_open: boolean };
  menu: { dish_id: string; name: string; price: number; veg_type: string; spice_level: number }[];
  items: { name: string; veg_type: string; quantity: number; line_total: number; added_by: string[] }[];
  total: number;
};

const NAME_KEY = "twiggy-guest-name";

/** What a friend sees from a group order link: no login, pick dishes, and they land in the host's cart. */
export function GroupOrder() {
  const { id } = useParams<{ id: string }>();
  const [group, setGroup] = useState<GroupView | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [added, setAdded] = useState<string | null>(null);

  // Remember the friend's name on this device, so adding a second dish needs no retyping.
  useEffect(() => {
    if (nameRef.current) nameRef.current.value = localStorage.getItem(NAME_KEY) ?? "";
  }, [group?.open]);

  // Others add at the same time, so refresh the list every 5 seconds while the link is open.
  useEffect(() => {
    let live = true;
    const load = () =>
      api<GroupView>(`/api/groups/${id}`)
        .then((g) => live && setGroup(g))
        .catch((e) => live && setError(e.message));
    void load();
    const t = setInterval(load, 5000);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, [id]);

  async function add(dishId: string, dishName: string) {
    setError(null);
    const name = nameRef.current?.value.trim() ?? "";
    if (!name) {
      setError("Enter your name first, so your friend knows who added what.");
      return;
    }
    localStorage.setItem(NAME_KEY, name);
    try {
      setGroup(await api<GroupView>(`/api/groups/${id}/items`, { method: "POST", json: { name, dish_id: dishId, quantity: 1 } }));
      setAdded(dishName);
      setTimeout(() => setAdded(null), 2500);
    } catch (e) {
      setError((e as { message: string }).message);
    }
  }

  return (
    <>
      {!group ? (
        <div className="bill mt-8 max-w-md px-6 py-6">
          {error ? (
            <>
              <p className="font-semibold">This link doesn&apos;t work</p>
              <p className="mt-1 text-ink-soft">{error}</p>
            </>
          ) : (
            <p className="font-print text-ink-soft">Opening the group order…</p>
          )}
        </div>
      ) : (
        <>
          <h1 className="mt-6 font-display text-3xl text-kokum md:text-4xl">
            {group.open ? `Add to ${group.host_name}'s order` : `${group.host_name}'s group order is closed`}
          </h1>
          <p className="mt-1 text-ink-soft">
            {group.restaurant.name}, {group.restaurant.cuisine}.{" "}
            {group.open
              ? `Only dishes that fit ${group.host_name}'s food rules are listed. ${group.host_name} checks the bill and places the order.`
              : group.status === "expired"
                ? `The link has expired. Ask ${group.host_name} for a new one.`
                : `The order has been placed, or ${group.host_name} stopped sharing it.`}
          </p>

          <div className="mt-6 grid gap-6 md:grid-cols-[1fr_20rem] md:items-start">
            {group.open && (
              <section aria-label="Menu" className="bill px-5 pt-5 pb-6">
                <label className="block text-sm font-semibold" htmlFor="guest-name">
                  Your name
                </label>
                <input
                  id="guest-name"
                  ref={nameRef}
                  maxLength={30}
                  placeholder="So everyone knows who added what"
                  className="mt-1 w-full rounded-md border border-steel-dark bg-white px-3 py-2"
                />
                {/* Next to the name field, so the result of an Add is seen even far down a long menu (the list stays put). */}
                <div aria-live="polite" className="sticky top-0 z-10 mt-2 min-h-5 bg-white text-sm">
                  {added && <p className="text-pudina">Added {added} to {group.host_name}&apos;s order.</p>}
                  {error && <p role="alert" className="text-chilli">{error}</p>}
                </div>
                {!group.restaurant.is_open && <p className="mt-3 text-sm text-chilli">{group.restaurant.name} is closed right now, so nothing can be added.</p>}
                {group.menu.length === 0 && group.restaurant.is_open && <p className="mt-3 text-sm text-ink-soft">No dishes here fit {group.host_name}&apos;s food rules.</p>}
                <ul className="font-print mt-4 divide-y divide-dashed divide-steel-dark">
                  {group.menu.map((d) => (
                    <li key={d.dish_id} className="flex items-center gap-2 py-2.5 text-[15px]">
                      <DietMark type={d.veg_type} />
                      <span className="min-w-0 leading-snug">{d.name}</span>
                      <span className="leader" aria-hidden />
                      <span className="font-semibold">{rupees(d.price)}</span>
                      <button
                        onClick={() => add(d.dish_id, d.name)}
                        aria-label={`Add ${d.name}`}
                        className="ml-1 shrink-0 rounded-md border border-kokum px-2.5 py-1 font-sans text-xs font-semibold text-kokum hover:bg-kokum hover:text-white"
                      >
                        Add
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <section aria-label="Added so far" className="bill px-5 pt-5 pb-6 md:sticky md:top-6">
              <h2 className="font-display text-xl text-kokum">Added so far</h2>
              {group.items.length === 0 ? (
                <p className="mt-3 text-sm text-ink-soft">Nothing yet.</p>
              ) : (
                <ul className="font-print mt-3 divide-y divide-dashed divide-steel-dark">
                  {group.items.map((i) => (
                    <li key={i.name} className="py-2">
                      <div className="flex items-baseline gap-2 text-[15px]">
                        <span>{i.quantity}×</span>
                        <span className="min-w-0 leading-snug">{i.name}</span>
                        <span className="leader" aria-hidden />
                        <span className="font-semibold">{rupees(i.line_total)}</span>
                      </div>
                      <p className="text-xs text-ink-soft">{i.added_by.length ? `Added by ${i.added_by.join(", ")}` : `Added by ${group.host_name}`}</p>
                    </li>
                  ))}
                </ul>
              )}
              <div className="font-print mt-2 flex items-baseline justify-between border-t-2 border-dashed border-ink pt-3">
                <span className="font-semibold">Total so far</span>
                <span className="text-2xl font-bold">{rupees(group.total)}</span>
              </div>
            </section>
          </div>

          <p className="mt-6 text-sm text-ink-soft">
            Want to order for yourself? <Link href="/signup" className="font-medium text-kokum underline">Create an account</Link>.
          </p>
        </>
      )}
    </>
  );
}
