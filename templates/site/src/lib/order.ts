import { formatPrice } from "./i18n";
import type { Lang, Price, Site } from "./types";

/** One line in a visitor's basket. `key` is stable for the same item on the same site. */
export interface OrderLine {
  key: string;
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

export type OrderAction =
  | { type: "add"; line: Omit<OrderLine, "qty"> }
  | { type: "set"; key: string; qty: number }
  | { type: "clear" }
  | { type: "load"; lines: OrderLine[] };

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

const words = {
  en: { hello: "Hello {name}! I'd like to order:", total: "Total", pickup: "I'll pick it up.", delivery: "Please deliver to:", from: "Name", note: "Note", sent: "(Sent from your website)" },
  am: { hello: "ሰላም {name}! ማዘዝ የምፈልገው፦", total: "ጠቅላላ", pickup: "መጥቼ እወስዳለሁ።", delivery: "እባክዎ ወደዚህ ያድርሱ፦", from: "ስም", note: "ማስታወሻ", sent: "(ከድረ-ገጽዎ የተላከ)" },
} as const;

/** The message the visitor sends: readable on a phone, with the total and how to get it. */
export function orderMessage(lines: OrderLine[], details: OrderDetails, siteName: string, lang: Lang): string {
  const w = words[lang];
  const out = [w.hello.replace("{name}", siteName)];
  for (const l of lines) out.push(`• ${l.qty} × ${l.name} — ${formatPrice({ ...l.price, amountMinor: l.price.amountMinor * l.qty }, lang)}`);
  out.push(`${w.total}: ${formatTotals(lines, lang)}`);
  out.push("");
  const address = details.address.trim();
  if (details.method === "delivery") out.push(address ? `${w.delivery} ${address}` : w.delivery.replace(/[:፦]$/, ""));
  else out.push(w.pickup);
  if (details.name.trim()) out.push(`${w.from}: ${details.name.trim()}`);
  if (details.note.trim()) out.push(`${w.note}: ${details.note.trim()}`);
  out.push(w.sent);
  return out.join("\n");
}

const digits = (v: string) => v.replace(/[^\d]/g, "");

/** Example handles in the starter sites: someone real may own them, so orders never go there. */
export const EXAMPLE_TELEGRAM = /^@?(yourbusiness|yourchurch|bolebunahouse)$/i;
const EXAMPLE_PHONE = /^\+?251911000000$/;

/** Where an order can go: the owner's Telegram and/or WhatsApp, with the message already typed. */
export function orderLinks(business: Site["business"], message: string): { telegram?: string; whatsapp?: string } {
  const text = encodeURIComponent(message);
  const tg = business.telegram && !EXAMPLE_TELEGRAM.test(business.telegram) ? business.telegram.replace(/^@/, "") : undefined;
  const wa = business.whatsapp && !EXAMPLE_PHONE.test(digits(business.whatsapp)) ? digits(business.whatsapp) : "";
  return {
    ...(tg ? { telegram: `https://t.me/${encodeURIComponent(tg)}?text=${text}` } : {}),
    ...(wa.length >= 9 ? { whatsapp: `https://wa.me/${wa}?text=${text}` } : {}),
  };
}

/**
 * Ordering is shown when the owner turned it on and there is a chat to send to. A starter site's
 * example handle still shows the basket (so templates demonstrate it); its send buttons don't.
 */
export function orderingOn(site: Site): boolean {
  return Boolean(site.ordering?.enabled && (site.business.telegram || (site.business.whatsapp && digits(site.business.whatsapp).length >= 9)));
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
    const { key, name, qty } = (l ?? {}) as { key?: unknown; name?: unknown; qty?: unknown };
    if (typeof key !== "string" || key.length > 200 || typeof name !== "string" || name.length > 200) continue;
    if (typeof qty !== "number" || !Number.isInteger(qty) || qty < 1) continue;
    if (!p || typeof p.amountMinor !== "number" || !Number.isSafeInteger(p.amountMinor) || p.amountMinor < 0) continue;
    if (p.currency !== "ETB" && p.currency !== "USD") continue;
    if (out.some((x) => x.key === key)) continue;
    out.push({ key, name, qty: Math.min(MAX_QTY, qty), price: { amountMinor: p.amountMinor, currency: p.currency } });
  }
  return out;
}
