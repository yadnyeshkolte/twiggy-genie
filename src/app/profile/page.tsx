"use client";

import { useState, useSyncExternalStore } from "react";
import { AppHeader } from "@/components/AppHeader";
import { type ProfileDraft, ProfileFields } from "@/components/ProfileFields";
import { useProfile } from "@/components/useProfile";
import { type Profile, api } from "@/lib/client/api";

const noSubscribe = () => () => {};

export default function ProfilePage() {
  const { profile, setProfile } = useProfile();
  const origin = useSyncExternalStore(noSubscribe, () => window.location.origin, () => "");
  const [token, setToken] = useState<string | null>(null);

  async function createToken() {
    const { token } = await api<{ token: string }>("/api/me/mcp-token", { method: "POST" });
    setToken(token);
  }

  const cursorConfig = JSON.stringify({ mcpServers: { twiggy: { url: `${origin}/mcp`, headers: { Authorization: `Bearer ${token ?? "<token>"}` } } } }, null, 2);

  return (
    <div className="min-h-screen">
      <AppHeader profile={profile} />
      <main className="mx-auto grid max-w-6xl grid-cols-1 gap-10 px-4 py-8 lg:grid-cols-2">
        <section>
          <h1 className="font-display text-3xl text-kokum">Your profile</h1>
          {profile ? <ProfileForm key={profile.id} profile={profile} onSaved={setProfile} /> : <p className="mt-6 text-ink-soft">Loading…</p>}
        </section>

        <section>
          <h2 className="font-display text-3xl text-kokum">Order from your own assistant</h2>
          <p className="mt-3 max-w-prose text-ink-soft">
            Twiggy works inside Claude, ChatGPT, Cursor or any MCP client. Create a personal token, add the server below, and ask for food there. The same diet, allergy and
            confirmation rules apply.
          </p>
          <button onClick={createToken} className="mt-4 rounded-xl bg-white px-5 py-2.5 font-semibold text-kokum shadow-[0_0_0_1px_var(--color-kokum)] hover:bg-kokum-soft">
            Create MCP token
          </button>
          {token && (
            <p className="mt-3 break-all rounded bg-haldi-soft p-3 text-sm">
              <span className="font-semibold">Copy it now, it won&apos;t be shown again:</span> {token}
            </p>
          )}
          <p className="mt-5 text-sm font-medium">Server URL</p>
          <code className="mt-1 block rounded-lg bg-white p-3 text-sm break-all">{origin}/mcp</code>
          <p className="mt-4 text-sm font-medium">Cursor (~/.cursor/mcp.json)</p>
          <pre className="mt-1 overflow-x-auto rounded-lg bg-white p-3 text-xs">{cursorConfig}</pre>
        </section>
      </main>
    </div>
  );
}

function ProfileForm({ profile, onSaved }: { profile: Profile; onSaved: (p: Profile) => void }) {
  const [draft, setDraft] = useState<ProfileDraft>({
    name: profile.name,
    city: profile.city,
    address: profile.address,
    diet: profile.diet,
    allergens: profile.allergens,
    budget: profile.default_budget,
  });
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);
    try {
      const { user } = await api<{ user: Profile }>("/api/me", { method: "PUT", json: draft });
      onSaved(user);
      setMessage({ ok: true, text: "Profile saved. Genie will use it from your next message." });
    } catch (err) {
      setMessage({ ok: false, text: (err as { message: string }).message });
    }
  }

  return (
    <form onSubmit={save} className="mt-6 space-y-5">
      <ProfileFields value={draft} onChange={setDraft} />
      {message && (
        <p role="status" className={`text-sm ${message.ok ? "text-pudina" : "text-chilli"}`}>
          {message.text}
        </p>
      )}
      <button className="rounded-xl bg-kokum px-6 py-3 font-semibold text-white shadow-[0_2px_0_var(--color-kokum-dark)] hover:bg-kokum-dark">Save profile</button>
    </form>
  );
}
