"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import type { Profile } from "@/lib/client/api";
import { DIET_LABEL } from "@/lib/client/api";

const NAV = [
  { href: "/genie", label: "Genie" },
  { href: "/orders", label: "Orders" },
  { href: "/profile", label: "Profile" },
];

export function Wordmark() {
  return (
    <Link href="/" className="font-display text-2xl leading-none text-kokum">
      Twiggy <span className="text-ink">Genie</span>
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
    <header className="border-b border-steel bg-white">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
        <Wordmark />
        <nav className="flex gap-1 text-sm">
          {NAV.map((n) => (
            <Link
              key={n.href}
              href={n.href}
              aria-current={path === n.href ? "page" : undefined}
              className={`rounded-md px-3 py-1.5 ${path === n.href ? "bg-kokum-soft font-semibold text-kokum" : "text-ink-soft hover:text-ink"}`}
            >
              {n.label}
            </Link>
          ))}
        </nav>
        {profile && (
          <div className="ml-auto flex items-center gap-3 text-sm">
            <span className="hidden text-ink-soft sm:inline">
              {profile.name}, {profile.city}. {DIET_LABEL[profile.diet]}
              {profile.allergens.length > 0 && `, no ${profile.allergens.join(", ").replace("_", " ")}`}
            </span>
            <button onClick={logout} className="rounded-md px-2 py-1 text-ink-soft hover:text-ink">
              Log out
            </button>
          </div>
        )}
      </div>
    </header>
  );
}
