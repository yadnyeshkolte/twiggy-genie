"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import type { Profile } from "@/lib/client/api";
import { DIET_LABEL } from "@/lib/client/api";
import { DietMark } from "./DietMark";
import { GenieMark } from "./GenieMark";

const NAV = [
  { href: "/genie", label: "Genie" },
  { href: "/orders", label: "Orders" },
  { href: "/profile", label: "Profile" },
];

export function Wordmark({ href = "/", compact = false }: { href?: string; compact?: boolean }) {
  return (
    <Link href={href} className="flex shrink-0 items-center gap-2 font-display text-xl leading-none whitespace-nowrap text-kokum sm:text-2xl">
      <GenieMark className="h-8 w-8 shrink-0" />
      <span className={compact ? "sr-only sm:not-sr-only" : ""}>
        Twiggy <span className="text-ink">Genie</span>
      </span>
    </Link>
  );
}

export function AppHeader({ profile }: { profile: Profile | null }) {
  const path = usePathname();
  const router = useRouter();
  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.replace("/login");
  }
  return (
    <header className="sticky top-0 z-30 border-b border-steel bg-white/90 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center gap-x-4 px-4 py-2.5 sm:gap-x-8">
        <Wordmark href="/genie" compact />
        <nav className="flex gap-0.5 text-sm whitespace-nowrap" aria-label="Main">
          {NAV.map((n) => {
            const here = path === n.href;
            return (
              <Link
                key={n.href}
                href={n.href}
                aria-current={here ? "page" : undefined}
                className={`relative px-2.5 py-2 sm:px-3 ${here ? "font-semibold text-kokum" : "text-ink-soft hover:text-ink"}`}
              >
                {n.label}
                {here && <span aria-hidden className="absolute inset-x-2.5 -bottom-[11px] h-0.5 rounded-full bg-kokum sm:inset-x-3" />}
              </Link>
            );
          })}
        </nav>
        {profile && (
          <div className="ml-auto flex items-center gap-2 text-sm whitespace-nowrap">
            <Link
              href="/profile"
              title="Your diet and allergies. Twiggy checks every dish against these."
              className="hidden items-center gap-2 rounded-full bg-page py-1 pr-3 pl-2 text-ink hover:bg-steel md:flex"
            >
              <DietMark type={profile.diet === "nonveg" ? "nonveg" : profile.diet === "eggetarian" ? "egg" : "veg"} />
              <span className="font-medium">{profile.name.replace(/\s*\(demo\)$/, "")}</span>
              <span className="hidden text-ink-soft lg:inline">
                {DIET_LABEL[profile.diet]}
                {profile.allergens.length > 0 && `, no ${profile.allergens.map((a) => a.replace("_", " ")).join(", ")}`}
              </span>
            </Link>
            <button onClick={logout} className="rounded-md px-2 py-1.5 text-ink-soft hover:text-ink">
              Log out
            </button>
          </div>
        )}
      </div>
    </header>
  );
}
