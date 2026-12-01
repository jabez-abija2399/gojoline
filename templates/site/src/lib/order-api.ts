import { BASE } from "./base";
import { publishMeta } from "./meta";
import { linkOrder, takeEarly } from "./order-early";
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

/** The order as the server priced it: what the site shows and sends once an order has a number. */
export interface PlacedOrder {
  number: string;
  token: string;
  /** The order page with its secret (#n=…&t=…): for the customer only. */
  trackUrl: string;
  /** The order page without the secret: safe to put in a chat message. */
  pageUrl: string;
  lines: OrderLine[];
}

export type PlaceResult =
  | ({ ok: true } & PlacedOrder)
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
    const body = (await res.json().catch(() => ({}))) as { number?: string; token?: string; trackUrl?: string; pageUrl?: string; currency?: unknown; error?: string; field?: string; lines?: unknown[] };
    if (res.status === 201 && body.number && body.token && body.trackUrl && body.pageUrl) {
      remember(body.number, body.token);
      return { ok: true, number: body.number, token: body.token, trackUrl: body.trackUrl, pageUrl: body.pageUrl, lines: pricedLines(body.lines, body.currency, lang) };
    }
    if (res.status === 422 && body.error === "lines" && Array.isArray(body.lines)) return { ok: false, kind: "lines", problems: body.lines as { index: number; reason: LineProblem }[] };
    if (res.status === 422 && body.error === "invalid" && typeof body.field === "string" && ["name", "phone", "address"].includes(body.field)) return { ok: false, kind: "field", field: body.field };
    if (res.status === 422 && body.error === "content") return { ok: false, kind: "field", field: "note" };
    return { ok: false, kind: "down" };
  } catch {
    return { ok: false, kind: "down" };
  }
}

/**
 * The server's lines as basket lines (names in the page's language, prices from the server). Lines
 * that don't look right are left out rather than shown with a made-up price.
 */
export function pricedLines(raw: unknown, currency: unknown, lang: Lang): OrderLine[] {
  if (!Array.isArray(raw) || (currency !== "ETB" && currency !== "USD")) return [];
  return raw.slice(0, 40).flatMap((l) => {
    const { item, name, qty, unitMinor } = (l ?? {}) as { item?: unknown; name?: { en?: unknown; am?: unknown }; qty?: unknown; unitMinor?: unknown };
    if (typeof item !== "string" || !Number.isInteger(qty) || !Number.isSafeInteger(unitMinor) || (qty as number) < 1 || (unitMinor as number) < 0) return [];
    const label = [name?.[lang], name?.en, name?.am].find((v): v is string => typeof v === "string" && v !== "") ?? item;
    return [{ key: item, item, name: label.slice(0, 200), qty: qty as number, price: { amountMinor: unitMinor as number, currency } }];
  });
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

/**
 * The order the page should show: the link's #n=…&t=… (the fragment never reaches a server), else
 * the latest from this browser. A secret in the query (?t=) is not read: it would be in logs.
 */
export function orderFromLocation(loc: Pick<Location, "hash">): { number: string; token: string } | null {
  const o = linkOrder(loc.hash);
  if (o) {
    remember(o.number, o.token);
    return o;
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

/** The order's status. */
export async function fetchOrder(number: string, token: string): Promise<TrackResult> {
  const api = orderApi();
  if (!api) return { ok: false, kind: "down" };
  try {
    // The request the page started early (lib/order-early.ts), else a new one. The secret goes in a
    // header, never the address (addresses end up in logs).
    const res = await (takeEarly(number) ?? fetch(`${api}/${encodeURIComponent(number)}`, { headers: { "X-Site-Key": publishMeta.siteKey!, "X-Order-Token": token }, cache: "no-store", signal: AbortSignal.timeout(15_000) }));
    if (!res) return { ok: false, kind: "down" };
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
