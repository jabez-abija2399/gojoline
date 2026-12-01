import { createHmac } from "node:crypto";
import { sameKey, siteOrigins } from "./submit";
import type { PublicSite } from "./types";

/*
 * The guards every public Data API action shares (orders, bookings, reviews): a published site, a request
 * from one of the site's own addresses with the site's key, and per-sender limit buckets.
 */

export interface PublicInput {
  projectId: string;
  origin: string | null;
  siteKey: string | null;
  ip: string;
}

export interface PublicResult {
  status: number;
  body: Record<string, unknown>;
  allowOrigin: string | null;
}

export const deny = (status: number, error: string, allowOrigin: string | null = null, extra: Record<string, unknown> = {}): PublicResult => ({ status, body: { error, ...extra }, allowOrigin });

/**
 * The sender, for a site's limits: an IPv4 address, or an IPv6 /48 (one home or office network can
 * hold many /64s, so a /64 bucket would let one sender look like many).
 */
export function senderBucket(ip: string): string {
  if (!ip.includes(":")) return ip;
  // Expanded to eight groups first, so every way of writing an address gives the same /48.
  const clean = ip.toLowerCase().replace(/^\[|\]$/g, "").split("%")[0]!;
  const [head = "", tail] = clean.split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const groups = tail === undefined ? left : [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill("0"), ...right];
  return `${groups.slice(0, 3).map((g) => (parseInt(g || "0", 16) || 0).toString(16)).join(":")}::/48`;
}

/** The key senders' networks are hashed with: a server secret in production (never a default there). */
export function senderSecretOf(given: string | undefined): string {
  if (given) return given;
  // Production (not the local e2e run, which has no APP_DOMAIN) never falls back to a known key.
  const localTest = process.env.E2E === "1" && !process.env.APP_DOMAIN;
  if (process.env.NODE_ENV === "production" && !localTest) throw new Error("BETTER_AUTH_SECRET is needed to key senders");
  return "dev-only-booking-sender-key";
}

/**
 * The sender's network as stored: an HMAC of its bucket (IPv4, or IPv6 /48) with a server secret,
 * under each feature's own label, so a stored hash never gives back an address.
 */
export const senderHmac = (label: string, ip: string, secret: string) => createHmac("sha256", `${label}:${secret}`).update(senderBucket(ip)).digest("hex").slice(0, 32);

/**
 * A published site, the request from one of its own addresses, with its key. A resting site takes
 * nothing new (`write`), but its customers can still follow what they have.
 */
export async function publicGuard(site: (projectId: string) => Promise<PublicSite | null>, input: PublicInput, opts: { write: boolean }): Promise<{ ok: true; site: PublicSite; allowOrigin: string } | { ok: false; result: PublicResult }> {
  const s = await site(input.projectId);
  if (!s || s.status !== "published") return { ok: false, result: deny(404, "not_found") };
  const allowOrigin = input.origin && siteOrigins(s).includes(input.origin) ? input.origin : null;
  if (opts.write && s.offline) return { ok: false, result: deny(404, "offline", allowOrigin) };
  if (!allowOrigin) return { ok: false, result: deny(403, "origin") };
  if (!s.siteKey || !input.siteKey || !sameKey(input.siteKey, s.siteKey)) return { ok: false, result: deny(403, "key", allowOrigin) };
  return { ok: true, site: s, allowOrigin };
}
