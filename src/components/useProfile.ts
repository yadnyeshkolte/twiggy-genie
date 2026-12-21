"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { type Profile, api } from "@/lib/client/api";

/** Loads the signed-in user; sends anonymous visitors to /login. */
export function useProfile() {
  const router = useRouter();
  const [profile, setProfile] = useState<Profile | null>(null);
  useEffect(() => {
    api<{ user: Profile }>("/api/me")
      .then(({ user }) => setProfile(user))
      .catch(() => router.replace("/login"));
  }, [router]);
  return { profile, setProfile };
}
