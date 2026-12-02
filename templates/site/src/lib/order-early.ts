import { publishMeta } from "./meta";
import type { TrackedOrder } from "./order-api";

/*
 * Locked: the order page's status request, started as soon as the page's script runs, before the
 * page's own chunk has arrived (on slow phones that chunk is a round trip of its own). Only sites
 * that take orders carry this (it is imported by components/Order.tsx).
 */

let early: { number: string; res: Promise<Response | null> } | null = null;

/**
 * What the order page's own tiny script (`order-early.js`, scripts/prerender.mjs) started, if it
 * ran first, and the order it already read (and showed: lib/status-paint.ts) once it came.
 */
type Started = { n: string; r: Promise<Response | null>; d?: TrackedOrder };
const fromPage = (): Started | undefined => (typeof window !== "undefined" ? (window as unknown as { __gojoOrder?: Started }).__gojoOrder : undefined);

/** The order the early script already read for this number, if it has. */
export function earlyOrder(number: string): TrackedOrder | undefined {
  const started = fromPage();
  return started?.n === number && started.d?.number === number ? started.d : undefined;
}

/** The link's #n=…&t=… (the fragment never reaches a server). */
export function linkOrder(hash: string): { number: string; token: string } | null {
  const p = new URLSearchParams(hash.replace(/^#/, ""));
  const number = p.get("n")?.toUpperCase();
  const token = p.get("t");
  return number && token && /^[A-Z]-\d{4}$/.test(number) && /^[\w-]{43}$/.test(token) ? { number, token } : null;
}

/** Starts the status request for the order in the link (once). */
export function startOrderFetch(hash: string): void {
  const o = linkOrder(hash);
  const started = fromPage();
  if (!early && o && started?.n === o.number) early = { number: o.number, res: started.r };
  if (early || !o || !publishMeta.dataApiUrl || !publishMeta.siteId || !publishMeta.siteKey) return;
  const url = `${publishMeta.dataApiUrl}/api/public/sites/${publishMeta.siteId}/orders/${encodeURIComponent(o.number)}`;
  early = { number: o.number, res: fetch(url, { headers: { "X-Site-Key": publishMeta.siteKey, "X-Order-Token": o.token }, cache: "no-store" }).catch(() => null) };
}

/** The early request for this order, if one was started (handed over once). */
export function takeEarly(number: string): Promise<Response | null> | null {
  const e = early;
  early = null;
  return e && e.number === number ? e.res : null;
}
