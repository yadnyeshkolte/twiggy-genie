"use client";

import Link from "next/link";
import { useEffect } from "react";

/** Any unexpected render error lands here instead of the framework's blank fallback. */
export default function Error({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-xl flex-col justify-center px-5 py-8">
      <div className="bill px-6 pt-6 pb-8">
        <h1 className="font-display text-4xl text-kokum">The kitchen dropped this page</h1>
        <p className="mt-3 text-ink-soft">Something broke while showing it. Your cart and orders are saved on the server, so nothing is lost. Try loading it again.</p>
        <div className="mt-6 flex flex-wrap gap-3">
          <button onClick={() => retry()} className="rounded-xl bg-kokum px-5 py-3 font-semibold text-white hover:bg-kokum-dark">
            Try again
          </button>
          <Link href="/genie" className="rounded-xl bg-page px-5 py-3 font-semibold hover:bg-steel">
            Back to Genie
          </Link>
        </div>
      </div>
    </main>
  );
}
