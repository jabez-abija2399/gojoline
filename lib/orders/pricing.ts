import type { CatalogItem } from "@/lib/availability/catalog";
import type { OrderLine } from "./types";

export const MAX_LINES = 40;
export const MAX_QTY = 99;

/** Why one of the basket's lines can't be ordered. */
export type LineProblem = "unknown" | "sold_out" | "qty" | "currency";

export type PriceResult =
  | { ok: true; lines: OrderLine[]; currency: string; totalMinor: number }
  | { ok: false; error: "empty" | "too_many_lines" }
  | { ok: false; error: "lines"; problems: { index: number; item: string; reason: LineProblem }[] };

/**
 * The order as the server prices it: every line's item must be on the published site and not sold
 * out; its price comes from the published catalogue (whatever the browser said is ignored); one
 * currency per order; quantities 1..99; the same item twice (it can sit on two pages) is one line.
 * Totals are integer minor units.
 */
export function priceOrder(requested: { item: unknown; qty: unknown }[], catalog: readonly CatalogItem[], soldOut: ReadonlySet<string>): PriceResult {
  if (requested.length === 0) return { ok: false, error: "empty" };
  if (requested.length > MAX_LINES) return { ok: false, error: "too_many_lines" };
  const byKey = new Map(catalog.map((i) => [i.key, i]));
  const problems: { index: number; item: string; reason: LineProblem }[] = [];
  const merged = new Map<string, OrderLine>();
  let currency: string | null = null;
  requested.forEach(({ item, qty }, index) => {
    const key = typeof item === "string" ? item.slice(0, 64) : "";
    const found = byKey.get(key);
    if (!found) return problems.push({ index, item: key, reason: "unknown" });
    if (soldOut.has(key)) return problems.push({ index, item: key, reason: "sold_out" });
    if (typeof qty !== "number" || !Number.isInteger(qty) || qty < 1 || qty > MAX_QTY) return problems.push({ index, item: key, reason: "qty" });
    currency ??= found.price.currency;
    if (found.price.currency !== currency) return problems.push({ index, item: key, reason: "currency" });
    const line = merged.get(key);
    if (line) {
      if (line.qty + qty > MAX_QTY) return problems.push({ index, item: key, reason: "qty" });
      line.qty += qty;
    } else {
      merged.set(key, { key, name: { ...(found.name.en ? { en: found.name.en } : {}), ...(found.name.am ? { am: found.name.am } : {}) }, unitMinor: found.price.amountMinor, qty });
    }
  });
  if (problems.length) return { ok: false, error: "lines", problems };
  const lines = [...merged.values()];
  const totalMinor = lines.reduce((sum, l) => sum + l.unitMinor * l.qty, 0);
  if (!Number.isSafeInteger(totalMinor)) return { ok: false, error: "lines", problems: lines.map((l, index) => ({ index, item: l.key, reason: "qty" as const })) };
  return { ok: true, lines, currency: currency!, totalMinor };
}
