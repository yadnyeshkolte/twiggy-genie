import { DIET_LABEL, type Profile } from "@/lib/client/api";

/** What the server checked this order against, as a rubber stamp on the bill. */
export function stampLines(profile: Pick<Profile, "diet" | "allergens"> | null | undefined): string[] {
  if (!profile) return [];
  const diet = DIET_LABEL[profile.diet] ?? profile.diet;
  const allergens = profile.allergens.map((a) => `No ${a.replace("_", " ")}`);
  return [diet, ...allergens].slice(0, 3);
}

export function Stamp({ lines, className = "" }: { lines: string[]; className?: string }) {
  if (!lines.length) return null;
  return (
    <div
      role="img"
      aria-label={`Checked for you: ${lines.join(", ")}`}
      className={`stamp pointer-events-none inline-flex shrink-0 -rotate-9 whitespace-nowrap select-none flex-col items-center rounded-md px-2.5 py-1 text-center leading-tight ${className}`}
    >
      <span className="font-print text-[10px] font-semibold uppercase tracking-[0.14em]">Checked for you</span>
      {lines.map((l) => (
        <span key={l} className="font-print text-[13px] font-bold">
          {l}
        </span>
      ))}
    </div>
  );
}
