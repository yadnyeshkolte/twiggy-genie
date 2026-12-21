"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { AuthShell } from "@/components/AuthShell";
import { type ProfileDraft, ProfileFields, inputCls } from "@/components/ProfileFields";
import { api } from "@/lib/client/api";

export default function SignupPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [profile, setProfile] = useState<ProfileDraft>({ name: "", city: "Bengaluru", address: "", diet: "veg", allergens: [], budget: 500 });
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setPending(true);
    setError(null);
    try {
      await api("/api/auth/signup", { method: "POST", json: { email, password, ...profile } });
      router.replace("/genie");
    } catch (err) {
      setError((err as { message: string }).message);
      setPending(false);
    }
  }

  return (
    <AuthShell title="Create your account" lede="Twiggy checks every dish against your diet and allergies, so set them carefully. You can change them later.">
      <form onSubmit={submit} className="mt-8 space-y-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1 block text-sm font-medium">Email</span>
            <input className={inputCls} type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </label>
          <label className="block">
            <span className="mb-1 block text-sm font-medium">Password (8+ characters)</span>
            <input className={inputCls} type="password" autoComplete="new-password" minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} required />
          </label>
        </div>
        <ProfileFields value={profile} onChange={setProfile} />
        {error && <p role="alert" className="text-sm text-chilli">{error}</p>}
        <button disabled={pending} className="w-full rounded-xl bg-kokum py-3 font-semibold text-white shadow-[0_2px_0_var(--color-kokum-dark)] hover:bg-kokum-dark disabled:opacity-50">
          {pending ? "Creating account…" : "Create account"}
        </button>
      </form>
      <p className="mt-6 text-sm text-ink-soft">
        Already have an account?{" "}
        <Link href="/login" className="font-semibold text-kokum">
          Log in
        </Link>
      </p>
    </AuthShell>
  );
}
