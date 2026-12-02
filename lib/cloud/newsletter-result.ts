import { createHmac } from "node:crypto";
import { sameKey } from "./submit";

/**
 * The result of pressing a subscription button, carried back to the page in its address. The site
 * name is shown only when it is signed by us and fresh (10 minutes), so nobody can make the page
 * say "You'll get news from <any name>" with a crafted link.
 */
const TTL_MS = 10 * 60_000;
const sign = (secret: string, done: string, site: string, exp: number) => createHmac("sha256", `newsletter-result:${secret}`).update(`${done}\n${site}\n${exp}`).digest("base64url").slice(0, 32);

export function resultQuery(secret: string, done: string, site: string, now = Date.now()): string {
  if (!site) return `done=${done}`;
  const exp = now + TTL_MS;
  return `done=${done}&s=${encodeURIComponent(site)}&e=${exp}&k=${sign(secret, done, site, exp)}`;
}

/** The site name from a result address, or null when it isn't ours, has been changed or is old. */
export function resultSite(secret: string, q: { done: string; s: string; e: string; k: string }, now = Date.now()): string | null {
  const exp = Number(q.e);
  if (!q.s || !q.k || !Number.isFinite(exp) || exp < now || exp > now + TTL_MS) return null;
  return sameKey(q.k, sign(secret, q.done, q.s, exp)) ? q.s : null;
}
