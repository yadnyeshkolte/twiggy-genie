import Link from "next/link";
import { DietMark } from "@/components/DietMark";
import { SITE_URL } from "@/lib/site";

const DEMO_STEPS = [
  { done: true, title: "Searched restaurants", detail: "veg only, spice 3+, up to ₹300, within 30 min: 5 restaurants, 4 unsafe dishes hidden" },
  { done: true, title: "Added to cart", detail: "1 item, ₹272" },
  { done: true, title: "Prepared the order preview", detail: "₹272, about 23 min" },
];

export default function Home() {
  return (
    <div className="min-h-screen">
      <header className="mx-auto flex max-w-6xl items-center gap-4 px-4 py-5">
        <span className="font-display text-2xl text-kokum">
          Twiggy <span className="text-ink">Genie</span>
        </span>
        <nav className="ml-auto flex items-center gap-2 text-sm">
          <Link href="/login" className="rounded-md px-3 py-2 text-ink-soft hover:text-ink">
            Log in
          </Link>
          <Link href="/signup" className="rounded-lg bg-kokum px-4 py-2 font-semibold text-white hover:bg-kokum-dark">
            Create account
          </Link>
        </nav>
      </header>

      <main>
        <section className="mx-auto grid max-w-6xl items-center gap-12 px-4 pb-20 pt-10 lg:grid-cols-[1.1fr_1fr]">
          <div>
            <h1 className="font-display text-6xl leading-[1.05] text-kokum sm:text-7xl">Bolo, kya khaoge?</h1>
            <p className="mt-6 max-w-[34rem] text-lg leading-relaxed text-ink-soft">
              Say what you want in plain words. Genie finds dishes that fit your diet and allergies, shows you the bill, and orders only when you say yes. It works here, and
              inside Claude, ChatGPT or Cursor.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/signup" className="rounded-lg bg-kokum px-6 py-3 font-semibold text-white hover:bg-kokum-dark">
                Start ordering
              </Link>
              <Link href="#assistants" className="rounded-lg border border-steel-dark bg-white px-6 py-3 font-semibold hover:border-kokum">
                Connect your assistant
              </Link>
            </div>
            <p className="mt-5 text-sm text-ink-soft">
              Just looking?{" "}
              <Link href="/login" className="font-semibold text-kokum">
                Log in
              </Link>{" "}
              as demo@twiggy.app with password twiggy-demo-2026 (vegetarian, allergic to peanuts, Bengaluru).
            </p>
          </div>

          <figure aria-label="Example conversation with Genie" className="rounded-2xl bg-steel p-5 sm:p-6">
            <p className="ml-auto w-fit max-w-[90%] rounded-2xl rounded-br-sm bg-kokum px-4 py-2.5 text-white">
              Something spicy under ₹300 that arrives in 30 minutes, no peanuts, I&apos;m vegetarian
            </p>
            <ul className="mt-4 space-y-1.5">
              {DEMO_STEPS.map((s) => (
                <li key={s.title} className="flex items-start gap-2 rounded-md border border-steel-dark/50 bg-white px-2.5 py-1.5 text-xs">
                  <span aria-hidden className="mt-1 h-2 w-2 shrink-0 rounded-full bg-pudina" />
                  <span className="font-semibold">{s.title}</span>
                  <span className="text-ink-soft">{s.detail}</span>
                </li>
              ))}
            </ul>
            <div className="bill mt-5 rounded-sm px-4 py-5">
              <p className="font-display text-lg text-kokum">Sweet Corner 85</p>
              <p className="mt-2 flex items-center gap-2 text-sm">
                <DietMark type="veg" />
                <span className="flex-1">1 × Mysore Masala Dosa (Regular)</span>
                <span className="font-medium">₹272</span>
              </p>
              <p className="mt-1 text-xs text-ink-soft">Spice 4 of 5, no peanuts</p>
              <div className="mt-3 flex items-baseline justify-between border-t-2 border-ink pt-2">
                <span className="font-semibold">Total</span>
                <span className="text-xl font-bold">₹272</span>
              </div>
              <p className="mt-3 rounded-lg bg-kokum py-2 text-center text-sm font-semibold text-white">Yes, place order</p>
            </div>
            <figcaption className="sr-only">Genie searches, fills the cart and waits for your yes before ordering.</figcaption>
          </figure>
        </section>

        <section id="assistants" className="border-t border-steel bg-white">
          <div className="mx-auto grid max-w-6xl gap-10 px-4 py-16 lg:grid-cols-2">
            <div>
              <h2 className="font-display text-4xl text-kokum">Order from any AI assistant</h2>
              <p className="mt-4 max-w-prose leading-relaxed text-ink-soft">
                Twiggy is a remote MCP server. Add it to Claude Desktop, Cursor or MCP Inspector with a personal token, and your assistant can search menus, fill a cart and
                place orders. Diet, allergy, budget and confirmation rules are enforced by Twiggy, not left to the assistant.
              </p>
              <p className="mt-4 text-sm text-ink-soft">
                Signed in? Create your token on the{" "}
                <Link href="/profile" className="font-semibold text-kokum">
                  profile page
                </Link>
                .
              </p>
            </div>
            <div className="space-y-4 text-sm">
              <div>
                <p className="font-medium">Server URL</p>
                <code className="mt-1 block break-all rounded bg-page p-3">{SITE_URL}/mcp</code>
                <p className="mt-1 text-ink-soft">Streamable HTTP, with the header Authorization: Bearer &lt;token&gt;</p>
              </div>
              <div>
                <p className="font-medium">Test token for automated checks</p>
                <pre className="mt-1 overflow-x-auto rounded bg-page p-3 text-xs leading-relaxed">{`curl -X POST ${SITE_URL}/api/eval/token \\
  -H 'content-type: application/json' \\
  -d '{"diet":"veg","allergens":["peanut"],
       "city":"Bengaluru","budget":500}'`}</pre>
              </div>
              <p className="text-ink-soft">
                Tools: search_restaurants, get_menu, add_to_cart, view_cart, preview_order, place_order, track_order, cancel_order.
              </p>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
