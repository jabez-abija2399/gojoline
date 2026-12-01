import { createHash, randomBytes } from "node:crypto";

/**
 * The secret in a customer's private link (an order, a booking): 32 random bytes (base64url, 43
 * characters). Only its SHA-256 is stored, so a database leak gives nobody a working link. Too long
 * to guess, so a plain hash (no salt or slow hash) is enough. Each kind hashes with its own label,
 * so an order's secret is never a booking's.
 */
export const SECRET_TOKEN = /^[A-Za-z0-9_-]{43}$/;

export function hashSecret(label: string, token: string): string {
  return createHash("sha256").update(`${label}:${token}`).digest("hex");
}

export function newSecret(label: string): { token: string; hash: string } {
  const token = randomBytes(32).toString("base64url");
  return { token, hash: hashSecret(label, token) };
}

/** The stored hash for a secret the customer sent, or null when it can't be one of ours. */
export function secretHashOf(label: string, raw: unknown): string | null {
  return typeof raw === "string" && SECRET_TOKEN.test(raw) ? hashSecret(label, raw) : null;
}
