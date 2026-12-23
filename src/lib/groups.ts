import { DomainError } from "./errors";

/** How long a group order link stays open, and the limits on what one link can add to the host's cart. */
export const GROUP_HOURS = 3;
export const GUEST_MAX_QTY = 5;
export const GROUP_MAX_LINES = 30;

/**
 * A friend's display name from a public form. It is shown to the host and other friends, so keep it short
 * and plain: letters (with accents and vowel signs, so "मीरा" survives), digits, spaces and . ' - only.
 * It never reaches the model (see cartForWeb).
 */
export function cleanGuestName(raw: unknown): string {
  const name = String(raw ?? "")
    .normalize("NFKC")
    .replace(/[^\p{L}\p{M}\p{N} .'-]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
  if (name.length < 1 || name.length > 30) {
    throw new DomainError("INVALID_NAME", "Enter your name (up to 30 letters), so your friend knows who added what.");
  }
  return name;
}

/** "Asha Rao" -> "Asha": friends see the host's first name and nothing else about them. */
export const firstName = (name: string) => name.trim().split(/\s+/)[0] || "Your friend";
