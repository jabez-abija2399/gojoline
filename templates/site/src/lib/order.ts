import { formatPrice } from "./i18n";
import type { Lang, Page, Price, Site } from "./types";

/** One line in a visitor's basket. `key` is stable for the same item on the same site. */
export interface OrderLine {
  key: string;
  /** The item's stable key (lib/items.ts): what "sold out" and the order record refer to. */
  item?: string;
  name: string;
  price: Price;
  qty: number;
}

export type OrderMethod = "pickup" | "delivery";

export interface OrderDetails {
  method: OrderMethod;
  name: string;
  address: string;
  note: string;
}

export const MAX_QTY = 99;
export const MAX_LINES = 40;

/**
 * Locked: the order tracking page of a site that takes orders ("/track-order", "/am/track-order").
 * The order number and its secret travel in the link's #fragment, which browsers never send to the
 * host (so they stay out of its logs): "#n=A-0042&t=<secret>".
 */
export const TRACK_PATH = "/track-order";

export function trackFragment(number: string, token: string): string {
  return `#n=${encodeURIComponent(number)}&t=${encodeURIComponent(token)}`;
}

export type OrderAction =
  | { type: "add"; line: Omit<OrderLine, "qty"> }
  | { type: "set"; key: string; qty: number }
  | { type: "clear" }
  | { type: "load"; lines: OrderLine[] }
  /** Takes out every line whose item is sold out. */
  | { type: "drop"; items: ReadonlySet<string> };

/** The basket: adding an item again raises its quantity; 0 removes it. */
export function orderReducer(lines: OrderLine[], action: OrderAction): OrderLine[] {
  switch (action.type) {
    case "add": {
      const found = lines.find((l) => l.key === action.line.key);
      if (found) return lines.map((l) => (l.key === found.key ? { ...l, qty: Math.min(MAX_QTY, l.qty + 1) } : l));
      if (lines.length >= MAX_LINES) return lines;
      return [...lines, { ...action.line, qty: 1 }];
    }
    case "set": {
      const qty = Math.max(0, Math.min(MAX_QTY, Math.floor(action.qty)));
      return qty === 0 ? lines.filter((l) => l.key !== action.key) : lines.map((l) => (l.key === action.key ? { ...l, qty } : l));
    }
    case "clear":
      return [];
    case "load":
      return action.lines;
    case "drop": {
      const kept = lines.filter((l) => !(l.item && action.items.has(l.item)));
      return kept.length === lines.length ? lines : kept;
    }
  }
}

export function itemCount(lines: OrderLine[]): number {
  return lines.reduce((n, l) => n + l.qty, 0);
}

/**
 * Totals per currency, in integer minor units (money is never a float). A basket is almost always
 * one currency; a tour site may mix Birr and dollars, so each gets its own total.
 */
export function totals(lines: OrderLine[]): Price[] {
  const by = new Map<Price["currency"], number>();
  for (const l of lines) by.set(l.price.currency, (by.get(l.price.currency) ?? 0) + l.price.amountMinor * l.qty);
  return [...by].map(([currency, amountMinor]) => ({ currency, amountMinor }));
}

export function formatTotals(lines: OrderLine[], lang: Lang): string {
  return totals(lines).map((p) => formatPrice(p, lang)).join(" + ");
}

/** A key for an item that survives re-renders: what it is and what it costs. */
export function lineKey(name: string, price: Price): string {
  return `${name.trim().toLowerCase()}|${price.amountMinor}|${price.currency}`;
}

const digits = (v: string) => v.replace(/[^\d]/g, "");

/**
 * Ordering is shown when the owner turned it on and there is a chat to send to. A starter site's
 * example handle still shows the basket (so templates demonstrate it); its send buttons don't.
 */
export function orderingOn(site: Site): boolean {
  return Boolean(site.ordering?.enabled && (site.business.telegram || (site.business.whatsapp && digits(site.business.whatsapp).length >= 9)));
}

/** The order tracking page every ordering site gets (prerendered shell; the status loads in the browser). */
export function trackPage(site: Site): (Page & { track: true }) | null {
  if (!orderingOn(site) || site.pages.some((p) => p.path === TRACK_PATH)) return null;
  return { path: TRACK_PATH, title: { en: "Your order", am: "ትዕዛዝዎ" }, sections: [], track: true };
}

/**
 * A basket saved in this browser tab, checked line by line: anything malformed is dropped and
 * amounts are kept to 1..99 (stored data is never trusted).
 */
export function parseSavedOrder(raw: string | null): OrderLine[] {
  let data: unknown;
  try {
    data = raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
  if (!Array.isArray(data)) return [];
  const out: OrderLine[] = [];
  for (const l of data.slice(0, MAX_LINES)) {
    const p = (l as { price?: { amountMinor?: unknown; currency?: unknown } })?.price;
    const { key, name, qty, item } = (l ?? {}) as { key?: unknown; name?: unknown; qty?: unknown; item?: unknown };
    if (typeof key !== "string" || key.length > 200 || typeof name !== "string" || name.length > 200) continue;
    if (typeof qty !== "number" || !Number.isInteger(qty) || qty < 1) continue;
    if (!p || typeof p.amountMinor !== "number" || !Number.isSafeInteger(p.amountMinor) || p.amountMinor < 0) continue;
    if (p.currency !== "ETB" && p.currency !== "USD") continue;
    if (out.some((x) => x.key === key)) continue;
    out.push({ key, ...(typeof item === "string" && item.length <= 64 ? { item } : {}), name, qty: Math.min(MAX_QTY, qty), price: { amountMinor: p.amountMinor, currency: p.currency } });
  }
  return out;
}
