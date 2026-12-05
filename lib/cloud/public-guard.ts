import { createHmac } from "node:crypto";
import { senderBucket, senderSecretOf } from "./sender";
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

export { senderBucket, senderSecretOf };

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
  // A free demo isn't the business's own site: it takes no orders, bookings or reviews (lib/demos).
  if (opts.write && (s.offline || s.demo)) return { ok: false, result: deny(404, "offline", allowOrigin) };
  if (!allowOrigin) return { ok: false, result: deny(403, "origin") };
  if (!s.siteKey || !input.siteKey || !sameKey(input.siteKey, s.siteKey)) return { ok: false, result: deny(403, "key", allowOrigin) };
  return { ok: true, site: s, allowOrigin };
}
