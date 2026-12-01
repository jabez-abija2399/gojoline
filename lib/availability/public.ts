import { parseItemKeys } from "./keys";

/**
 * What the public `/info` answer says about availability: the sold-out keys, checked again, and
 * nothing at all when none are (keeps the answer small for most sites).
 */
export function soldOutPatch(keys: unknown): { soldOut?: string[] } {
  const out = parseItemKeys(keys);
  return out.length ? { soldOut: out } : {};
}

/**
 * Lines of a basket order whose items are sold out. `keys` comes from the visitor's browser (one
 * per line, in the order of the order's lines); anything malformed is ignored. Returns the
 * line indexes and keys that match.
 */
export function soldOutLines(keys: unknown, soldOut: readonly string[]): { index: number; key: string }[] {
  if (!Array.isArray(keys) || soldOut.length === 0) return [];
  const out = new Set(soldOut);
  return keys.slice(0, 40).flatMap((k, index) => (typeof k === "string" && out.has(k) ? [{ index, key: k }] : []));
}
