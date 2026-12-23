import { Wordmark } from "./AppHeader";
import { Stamp } from "./Stamp";

/** Sign-in and sign-up frame: the form on the right, a brand panel on the left (wide screens only). */
export function AuthShell({ title, lede, children }: { title: string; lede: string; children: React.ReactNode }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <aside className="cloth hidden overflow-hidden bg-kokum-dark p-12 text-white [--cloth-ink:var(--color-haldi)] [--cloth-strength:0.12] lg:flex lg:flex-col">
        <div className="[&_a]:text-white [&_span_span]:text-haldi">
          <Wordmark />
        </div>
        <p className="mt-auto font-display text-6xl leading-[1.02]">
          Bolo,
          <br />
          kya khaoge?
        </p>
        <p className="mt-6 max-w-sm leading-relaxed text-white/75">Your diet and allergies are checked on every dish, by Twiggy itself, before anything reaches your bill.</p>
        <div className="bill mt-10 flex w-full max-w-sm items-center gap-4 px-5 py-4 text-ink">
          <div className="min-w-0 flex-1">
            <p className="font-display text-lg text-kokum">Sweet Corner 85</p>
            <p className="font-print mt-1 flex items-baseline gap-2">
              <span>1× Mysore Masala Dosa</span>
              <span className="leader" aria-hidden />
              <span className="font-semibold">₹272</span>
            </p>
          </div>
          <Stamp lines={["Vegetarian", "No peanut"]} className="shrink-0" />
        </div>
      </aside>
      <main className="flex flex-col px-5 py-8 sm:px-10 lg:justify-center lg:py-16">
        <div className="lg:hidden">
          <Wordmark />
        </div>
        <div className="mx-auto mt-10 w-full max-w-lg lg:mt-0">
          <h1 className="font-display text-4xl text-kokum">{title}</h1>
          <p className="mt-2 text-ink-soft">{lede}</p>
          {children}
        </div>
      </main>
    </div>
  );
}
