"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { AuthShell } from "@/components/AuthShell";
import { inputCls } from "@/components/ProfileFields";
import { api } from "@/lib/client/api";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function logIn(creds: { email: string; password: string }) {
    setPending(true);
    setError(null);
    try {
      await api("/api/auth/login", { method: "POST", json: creds });
      router.replace("/genie");
    } catch (err) {
      setError((err as { message: string }).message);
      setPending(false);
    }
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    void logIn({ email, password });
  }

  return (
    <AuthShell title="Welcome back" lede="Log in and tell Genie what you're hungry for.">
      <form onSubmit={submit} className="mt-8 space-y-4">
        <label className="block">
          <span className="mb-1 block text-sm font-medium">Email</span>
          <input className={inputCls} type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-medium">Password</span>
          <input className={inputCls} type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </label>
        {error && <p role="alert" className="text-sm text-chilli">{error}</p>}
        <button disabled={pending} className="w-full rounded-xl bg-kokum py-3 font-semibold text-white shadow-[0_2px_0_var(--color-kokum-dark)] hover:bg-kokum-dark disabled:opacity-50">
          {pending ? "Logging in…" : "Log in"}
        </button>
      </form>

      <div className="bill mt-10 px-5 py-4">
        <p className="font-semibold">Just looking around?</p>
        <p className="mt-1 text-sm text-ink-soft">The demo account is vegetarian, allergic to peanuts and in Bengaluru.</p>
        <button
          type="button"
          disabled={pending}
          onClick={() => logIn({ email: "demo@twiggy.app", password: "twiggy-demo-2026" })}
          className="mt-3 rounded-lg bg-page px-4 py-2 text-sm font-semibold text-kokum hover:bg-kokum-soft disabled:opacity-50"
        >
          Log in as the demo user
        </button>
      </div>

      <p className="mt-8 text-sm text-ink-soft">
        New to Twiggy?{" "}
        <Link href="/signup" className="font-semibold text-kokum">
          Create an account
        </Link>
      </p>
    </AuthShell>
  );
}
