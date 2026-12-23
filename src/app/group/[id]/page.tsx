import { Suspense } from "react";
import { Wordmark } from "@/components/AppHeader";
import { GroupOrder } from "./GroupOrder";

/** A group order link. The shell renders straight away; the part that reads the link id streams in. */
export default function GroupOrderPage() {
  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-6 md:py-8">
      <Wordmark />
      <Suspense
        fallback={
          <div className="bill mt-8 max-w-md px-6 py-6">
            <p className="font-print text-ink-soft">Opening the group order…</p>
          </div>
        }
      >
        <GroupOrder />
      </Suspense>
    </main>
  );
}
