"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Wordmark } from "@/components/AppHeader";
import { inputCls } from "@/components/ProfileFields";
import { api } from "@/lib/client/api";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setPending(true);
    setError(null);
    try {
      await api("/api/auth/login", { method: "POST", json: { email, password } });
      router.replace("/genie");
    } catch (err) {
      setError((err as { message: string }).message);
      setPending(false);
    }
  }

  return (
    <main className="mx-auto w-full max-w-sm px-4 py-16">
      <Wordmark />
      <h1 className="mt-8 text-2xl font-bold">Log in</h1>
      <form onSubmit={submit} className="mt-6 space-y-4">
        <label className="block">
          <span className="mb-1 block text-sm font-medium">Email</span>
          <input className={inputCls} type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-medium">Password</span>
          <input className={inputCls} type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </label>
        {error && <p role="alert" className="text-sm text-chilli">{error}</p>}
        <button disabled={pending} className="w-full rounded-lg bg-kokum py-2.5 font-semibold text-white hover:bg-kokum-dark disabled:opacity-50">
          {pending ? "Logging in…" : "Log in"}
        </button>
      </form>
      <p className="mt-6 text-sm text-ink-soft">
        New to Twiggy?{" "}
        <Link href="/signup" className="font-semibold text-kokum">
          Create an account
        </Link>
      </p>
    </main>
  );
}
