import Link from "next/link";
import { Wordmark } from "@/components/AppHeader";

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-xl flex-col px-5 py-8">
      <Wordmark />
      <div className="bill mt-16 px-6 pt-6 pb-8">
        <p className="font-print text-sm text-ink-soft">Error 404</p>
        <h1 className="mt-1 font-display text-4xl text-kokum">This dish isn&apos;t on the menu</h1>
        <p className="mt-3 text-ink-soft">The page you asked for doesn&apos;t exist. It may have moved, or the link has a typo.</p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link href="/genie" className="rounded-xl bg-kokum px-5 py-3 font-semibold text-white hover:bg-kokum-dark">
            Ask Genie
          </Link>
          <Link href="/" className="rounded-xl bg-page px-5 py-3 font-semibold hover:bg-steel">
            Go to the home page
          </Link>
        </div>
      </div>
    </main>
  );
}
