import { BASE } from "./base";
import { publishMeta } from "./meta";
import type { OrderDetails, OrderLine } from "./order";
import type { Lang } from "./types";

/*
 * Locked: the site's link to Gojoline's order API (loaded with the basket sheet and the order
 * page, never with the page itself). The server prices every order from the published menu; the
 * browser only says which items and how many.
 */

/** The order API of this site, or null (live preview, template demos: the chat-only basket). */
export function orderApi(): string | null {
  return publishMeta.dataApiUrl && publishMeta.siteId && publishMeta.siteKey ? `${publishMeta.dataApiUrl}/api/public/sites/${publishMeta.siteId}/orders` : null;
}

export type LineProblem = "unknown" | "sold_out" | "qty" | "currency";

export type PlaceResult =
  | { ok: true; number: string; token: string; trackUrl: string }
  /** Lines the server refused (by their place in the basket). */
  | { ok: false; kind: "lines"; problems: { index: number; reason: LineProblem }[] }
  /** A field to fix: name, phone, address. */
  | { ok: false; kind: "field"; field: string }
  /** Anything else (offline, the API down, ordering switched off): send it in the chat instead. */
  | { ok: false; kind: "down" };

export async function placeOrder(lines: OrderLine[], details: OrderDetails & { phone: string }, lang: Lang): Promise<PlaceResult> {
  const api = orderApi();
  if (!api) return { ok: false, kind: "down" };
  try {
    const res = await fetch(api, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Site-Key": publishMeta.siteKey! },
      body: JSON.stringify({
        lines: lines.map((l) => ({ item: l.item ?? "", qty: l.qty })),
        method: details.method,
        name: details.name.trim(),
        phone: details.phone.trim(),
        ...(details.method === "delivery" ? { address: details.address.trim() } : {}),
        ...(details.note.trim() ? { note: details.note.trim() } : {}),
        lang,
        _hp: "",
        // Time on the page: the API ignores orders sent within a second and a half of opening it (bots).
        _ms: Math.round(performance.now()),
      }),
      signal: AbortSignal.timeout(15_000),
    });
    const body = (await res.json().catch(() => ({}))) as { number?: string; token?: string; trackUrl?: string; error?: string; field?: string; lines?: { index: number; reason: LineProblem }[] };
    if (res.status === 201 && body.number && body.token && body.trackUrl) {
      remember(body.number, body.token);
      return { ok: true, number: body.number, token: body.token, trackUrl: body.trackUrl };
    }
    if (res.status === 422 && body.error === "lines" && Array.isArray(body.lines)) return { ok: false, kind: "lines", problems: body.lines };
    if (res.status === 422 && body.error === "invalid" && typeof body.field === "string" && ["name", "phone", "address"].includes(body.field)) return { ok: false, kind: "field", field: body.field };
    if (res.status === 422 && body.error === "content") return { ok: false, kind: "field", field: "note" };
    return { ok: false, kind: "down" };
  } catch {
    return { ok: false, kind: "down" };
  }
}

const RECENT = () => `gojo-orders:${BASE}`;

/** The last few orders from this browser, so the order page opens without the link. */
function remember(number: string, token: string) {
  try {
    const list = recentOrders().filter((o) => o.number !== number);
    localStorage.setItem(RECENT(), JSON.stringify([{ number, token }, ...list].slice(0, 5)));
  } catch {
    // Storage off: the link in the chat and on screen still works.
  }
}

export function recentOrders(): { number: string; token: string }[] {
  try {
    const v = JSON.parse(localStorage.getItem(RECENT()) ?? "[]") as unknown;
    return Array.isArray(v) ? v.filter((o): o is { number: string; token: string } => typeof o?.number === "string" && typeof o?.token === "string" && /^[A-Z]-\d{4}$/.test(o.number) && /^[\w-]{43}$/.test(o.token)) : [];
  } catch {
    return [];
  }
}

/** The order the page should show: the link's #n=…&t=… (or ?n=…&t=…), else the latest from this browser. */
export function orderFromLocation(loc: Pick<Location, "hash" | "search">): { number: string; token: string } | null {
  for (const raw of [loc.hash.replace(/^#/, ""), loc.search.replace(/^\?/, "")]) {
    const p = new URLSearchParams(raw);
    const number = p.get("n")?.toUpperCase();
    const token = p.get("t");
    if (number && token && /^[A-Z]-\d{4}$/.test(number) && /^[\w-]{43}$/.test(token)) return { number, token };
  }
  return recentOrders()[0] ?? null;
}

export interface TrackedOrder {
  number: string;
  status: "placed" | "payment_claimed" | "confirmed" | "paid" | "ready" | "delivered" | "cancelled";
  next: "pay" | "wait_confirm" | "wait" | "preparing" | "ready" | "done" | "cancelled";
  lines: { name: { en?: string; am?: string }; qty: number; unitMinor: number }[];
  currency: string;
  totalMinor: number;
  method: "pickup" | "delivery";
  txRef: string | null;
  pay: { kind: string; name?: { en?: string; am?: string }; account: string; holder: { en?: string; am?: string } }[];
}

export type TrackResult = { ok: true; order: TrackedOrder } | { ok: false; kind: "not_found" | "down" | "invalid" | "late" };

/** The order's status (a plain GET: the site key in the query, so no preflight on slow phones). */
export async function fetchOrder(number: string, token: string): Promise<TrackResult> {
  const api = orderApi();
  if (!api) return { ok: false, kind: "down" };
  try {
    const res = await fetch(`${api}/${encodeURIComponent(number)}?t=${encodeURIComponent(token)}&key=${encodeURIComponent(publishMeta.siteKey!)}`, { cache: "no-store", signal: AbortSignal.timeout(15_000) });
    if (res.status === 404) return { ok: false, kind: "not_found" };
    if (!res.ok) return { ok: false, kind: "down" };
    return { ok: true, order: (await res.json()) as TrackedOrder };
  } catch {
    return { ok: false, kind: "down" };
  }
}

/** The customer's transaction ID for their transfer: the order becomes "payment to check". */
export async function claimOrder(number: string, token: string, ref: string, method: "telebirr" | "cbe" | "other"): Promise<TrackResult> {
  const api = orderApi();
  if (!api) return { ok: false, kind: "down" };
  try {
    const res = await fetch(`${api}/${encodeURIComponent(number)}/claim`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Site-Key": publishMeta.siteKey! },
      body: JSON.stringify({ t: token, ref, method }),
      signal: AbortSignal.timeout(15_000),
    });
    if (res.ok) return { ok: true, order: (await res.json()) as TrackedOrder };
    if (res.status === 404) return { ok: false, kind: "not_found" };
    if (res.status === 422) return { ok: false, kind: "invalid" };
    if (res.status === 409) return { ok: false, kind: "late" };
    return { ok: false, kind: "down" };
  } catch {
    return { ok: false, kind: "down" };
  }
}

/** A transaction ID as the API accepts it (spaces dropped). */
export const TX_REF = /^[A-Za-z0-9][A-Za-z0-9-]{5,31}$/;
