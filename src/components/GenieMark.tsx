/** Twiggy Genie's mark: a katori (bowl) with a wish-spark rising from it. Same drawing as app/icon.svg. */
export function GenieMark({ className = "h-8 w-8" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={`shrink-0 ${className}`} aria-hidden>
      <rect width="32" height="32" rx="9" fill="#7a1f4c" />
      <path d="M6.5 17h19a9.5 9.5 0 0 1-19 0Z" fill="#fff" />
      <path d="M11 25.6h10" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
      <path d="M16 4.5c.5 3.2 1.3 4 4.5 4.5-3.2.5-4 1.3-4.5 4.5-.5-3.2-1.3-4-4.5-4.5 3.2-.5 4-1.3 4.5-4.5Z" fill="#e8a90c" />
    </svg>
  );
}
