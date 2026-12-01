import { createHash, randomBytes } from "node:crypto";

/**
 * The secret in an order's tracking link: 32 random bytes (base64url, 43 characters). Only its
 * SHA-256 is stored, so a database leak gives nobody a working link. Too long to guess, so a plain
 * hash (no salt or slow hash) is enough: there is nothing to brute-force.
 */
export const TOKEN = /^[A-Za-z0-9_-]{43}$/;

export function newOrderToken(): { token: string; hash: string } {
  const token = randomBytes(32).toString("base64url");
  return { token, hash: hashOrderToken(token) };
}

export function hashOrderToken(token: string): string {
  return createHash("sha256").update(`gojo-order:${token}`).digest("hex");
}

/** The stored hash for a token the customer sent, or null when it can't be one of ours. */
export function tokenHashOf(raw: unknown): string | null {
  return typeof raw === "string" && TOKEN.test(raw) ? hashOrderToken(raw) : null;
}
