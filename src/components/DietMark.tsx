/** India's FSSAI food marks: green square with a dot (veg), brown square with a triangle (non-veg), egg in yellow. */
export function DietMark({ type, className = "" }: { type: string; className?: string }) {
  const color = type === "veg" ? "#2e7d5b" : type === "egg" ? "#c99700" : "#8a3b12";
  const label = type === "veg" ? "Vegetarian" : type === "egg" ? "Contains egg" : "Non-vegetarian";
  return (
    <svg viewBox="0 0 14 14" className={`inline-block h-3.5 w-3.5 shrink-0 ${className}`} role="img" aria-label={label}>
      <rect x="0.75" y="0.75" width="12.5" height="12.5" rx="1.5" fill="none" stroke={color} strokeWidth="1.5" />
      {type === "veg" ? <circle cx="7" cy="7" r="3.2" fill={color} /> : <path d="M7 3.4 10.4 10H3.6Z" fill={color} />}
    </svg>
  );
}
