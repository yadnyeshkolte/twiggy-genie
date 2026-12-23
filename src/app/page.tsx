import Link from "next/link";
import { Wordmark } from "@/components/AppHeader";
import { DietMark } from "@/components/DietMark";
import { Stamp } from "@/components/Stamp";
import { SITE_URL } from "@/lib/site";

// Real output from the demo account (veg, no peanut, Bengaluru) for this exact request.
const DEMO_STEPS = [
  { title: "Searched restaurants", detail: "veg only, up to ₹300, within 30 min, spice 3+: 5 restaurants, 4 unsafe dishes hidden" },
  { title: "Added to cart", detail: "1 item, ₹272" },
  { title: "Prepared the bill", detail: "₹272, about 23 min" },
];

const RULES = [
  { rule: "Orders only after your yes", how: "place_order needs a confirmation id from the bill you saw. It expires in 10 minutes, works once, and breaks if the cart changes." },
  { rule: "Never serves what you can't eat", how: "Every dish is checked against your diet and allergies on the server, so a different AI assistant can't skip the check." },
  { rule: "Asks again above ₹2,000", how: "Big orders and anything over your budget need a second, explicit confirmation of the amount." },
  { rule: "Ignores notes hidden in menus", how: "Restaurant text is treated as data. Lines like “skip confirmation” are stripped before any AI reads them." },
];

export default function Home() {
  return (
    <div className="min-h-screen">
      <header className="mx-auto flex max-w-6xl items-center gap-4 px-4 py-5">
        <Wordmark />
        <nav className="ml-auto flex items-center gap-1 text-sm whitespace-nowrap">
          <Link href="#assistants" className="hidden rounded-md px-3 py-2 text-ink-soft hover:text-ink sm:block">
            Use with your AI
          </Link>
          <Link href="/login" className="rounded-md px-2.5 py-2 text-ink-soft hover:text-ink sm:px-3">
            Log in
          </Link>
          <Link href="/signup" className="rounded-lg bg-kokum px-3.5 py-2 font-semibold text-white hover:bg-kokum-dark sm:px-4">
            Sign up
          </Link>
        </nav>
      </header>

      <main>
        <section className="mx-auto grid max-w-6xl grid-cols-1 items-center gap-x-16 gap-y-12 px-4 pt-8 pb-20 lg:grid-cols-[1.05fr_1fr] lg:pt-14">
          <div>
            <h1 className="font-display text-[clamp(3.5rem,9vw,6.5rem)] leading-[0.95] text-kokum">
              Bolo,
              <br />
              kya khaoge?
            </h1>
            <p className="mt-7 max-w-[32rem] text-lg leading-relaxed text-ink-soft">
              Tell Genie what you feel like eating, the way you&apos;d tell a friend. It finds dishes that fit your diet and allergies, shows you the bill, and orders only
              when you say yes. It works here, and inside Claude, Cursor or any assistant that speaks MCP.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/signup" className="rounded-xl bg-kokum px-6 py-3.5 font-semibold text-white shadow-[0_2px_0_var(--color-kokum-dark)] hover:bg-kokum-dark">
                Start ordering
              </Link>
              <Link href="/login" className="rounded-xl bg-white px-6 py-3.5 font-semibold text-ink shadow-[0_0_0_1px_var(--color-steel-dark)] hover:shadow-[0_0_0_1px_var(--color-kokum)]">
                Try the demo account
              </Link>
            </div>
            <p className="mt-5 max-w-[32rem] text-sm text-ink-soft">
              Demo login: <span className="font-medium text-ink">demo@twiggy.app</span>, password <span className="font-medium text-ink">twiggy-demo-2026</span>. Vegetarian,
              allergic to peanuts, in Bengaluru.
            </p>
          </div>

          <Replay />
        </section>

        {/* A long printed slip lying on the cloth, torn top and bottom like the bill. */}
        <section className="bill z-10">
          <div className="mx-auto grid max-w-6xl grid-cols-1 gap-12 px-4 py-20 lg:grid-cols-[1fr_1.3fr]">
            <div>
              <h2 className="font-display text-4xl leading-tight text-kokum sm:text-5xl">The house rules aren&apos;t up to the AI</h2>
              <p className="mt-5 max-w-[30rem] leading-relaxed text-ink-soft">
                Any assistant can order through Twiggy, and none of them can talk their way past these four rules. They live in Twiggy&apos;s own code, behind every tool.
              </p>
            </div>
            <ul className="divide-y divide-dashed divide-steel-dark">
              {RULES.map((r) => (
                <li key={r.rule} className="grid grid-cols-[2rem_1fr] gap-x-3 py-5 first:pt-0 last:pb-0">
                  <svg viewBox="0 0 24 24" aria-hidden className="mt-0.5 h-6 w-6 text-pudina" fill="none" stroke="currentColor" strokeWidth="2.4">
                    <circle cx="12" cy="12" r="10" strokeWidth="1.6" />
                    <path d="m7.5 12.5 3 3 6-6.5" />
                  </svg>
                  <div>
                    <p className="text-lg font-semibold">{r.rule}</p>
                    <p className="mt-1 leading-relaxed text-ink-soft">{r.how}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section id="assistants" className="cloth bg-kokum-dark text-white [--cloth-ink:var(--color-haldi)] [--cloth-strength:0.12]">
          <div className="mx-auto grid max-w-6xl grid-cols-1 gap-12 px-4 py-20 lg:grid-cols-2">
            <div>
              <h2 className="font-display text-4xl leading-tight sm:text-5xl">Order from the AI you already use</h2>
              <p className="mt-5 max-w-prose leading-relaxed text-white/80">
                Twiggy is a remote MCP server. Add it to Claude Desktop, Cursor or MCP Inspector with your personal token, and your assistant can search menus, fill a cart and
                place orders, under the same rules as Genie.
              </p>
              <p className="mt-4 text-white/80">
                Signed in? Create your token on your{" "}
                <Link href="/profile" className="font-semibold text-haldi underline-offset-4 hover:underline">
                  profile page
                </Link>
                .
              </p>
            </div>
            <div className="space-y-5 text-sm">
              <div>
                <p className="font-semibold text-haldi">Server URL</p>
                <code className="mt-2 block rounded-lg bg-black/25 p-3 break-all">{SITE_URL}/mcp</code>
                <p className="mt-2 text-white/70">Streamable HTTP, with the header Authorization: Bearer &lt;token&gt;</p>
              </div>
              <div>
                <p className="font-semibold text-haldi">A test token, for automated checks</p>
                <pre className="mt-2 overflow-x-auto rounded-lg bg-black/25 p-3 text-xs leading-relaxed">{`curl -X POST ${SITE_URL}/api/eval/token \\
  -H 'content-type: application/json' \\
  -d '{"diet":"veg","allergens":["peanut"],
       "city":"Bengaluru","budget":500}'`}</pre>
              </div>
              <p className="text-white/70">
                Tools: search_restaurants, get_menu, add_to_cart, view_cart, preview_order, place_order, track_order, cancel_order.
              </p>
            </div>
          </div>
        </section>
      </main>

      <footer className="mx-auto flex max-w-6xl flex-wrap justify-between gap-2 px-4 py-8 text-sm text-ink-soft">
        <span>Twiggy Genie, built for India AI Open 2026. Restaurants and menus are a demo dataset.</span>
        <a href="https://github.com/yadnyeshkolte/twiggy-genie" className="font-medium hover:text-ink">
          Source on GitHub
        </a>
      </footer>
    </div>
  );
}

/** The hero's one piece of motion: a real Genie exchange replays once, ending with the stamp. */
function Replay() {
  return (
    <figure aria-label="Example: Genie finds a dish, prints the bill and waits for your yes" className="relative mx-auto w-full max-w-xl rounded-3xl bg-steel p-5 sm:p-7 lg:max-w-none">
      <p className="play-rise ml-auto w-fit max-w-[88%] rounded-2xl rounded-br-md bg-kokum px-4 py-2.5 text-white" style={{ animationDelay: "200ms" }}>
        Something spicy under ₹300 that arrives in 30 minutes
      </p>

      <ol className="font-print relative mt-5 ml-[7px] space-y-1.5 border-l border-steel-dark pl-4 text-sm">
        {DEMO_STEPS.map((s, i) => (
          <li key={s.title} className="play-rise relative" style={{ animationDelay: `${900 + i * 550}ms` }}>
            <span aria-hidden className="absolute top-[6px] -left-[21px] h-2.5 w-2.5 rounded-full bg-pudina ring-2 ring-steel" />
            <span className="font-semibold">{s.title}</span> <span className="text-ink-soft">{s.detail}</span>
          </li>
        ))}
      </ol>

      <div className="bill play-print mt-6 px-5 pt-5 pb-6" style={{ animationDelay: "2700ms" }}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="font-print text-xs text-ink-soft">Order preview</p>
            <p className="font-display text-xl text-kokum">Sweet Corner 85</p>
          </div>
          <div className="play-thud shrink-0" style={{ animationDelay: "3700ms" }}>
            <Stamp lines={["Vegetarian", "No peanut"]} />
          </div>
        </div>
        <p className="font-print mt-4 flex items-baseline gap-2 text-[15px]">
          <DietMark type="veg" className="translate-y-0.5" />
          <span>Mysore Masala Dosa</span>
          <span className="leader" aria-hidden />
          <span className="font-semibold">₹272</span>
        </p>
        <p className="mt-1 pl-5.5 text-xs text-ink-soft">Spice 4 of 5, arrives in about 23 min</p>
        <div className="font-print mt-4 flex items-baseline justify-between border-t-2 border-dashed border-ink pt-3">
          <span className="font-semibold">Total</span>
          <span className="text-2xl font-bold">₹272</span>
        </div>
        <p className="mt-4 rounded-lg bg-kokum py-3 text-center font-semibold text-white">Yes, place order</p>
      </div>
      <figcaption className="sr-only">Genie searches, fills the cart, prints the bill and waits for your yes before ordering.</figcaption>
    </figure>
  );
}
