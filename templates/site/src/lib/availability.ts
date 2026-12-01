import { useSyncExternalStore } from "react";
import type { Lang } from "./types";

/*
 * Locked: what the owner has marked sold out today (item keys from lib/items.ts), as the runtime
 * info says. Pages are baked with everything available; when the answer arrives, sold-out items
 * show "Sold out" over their price and their Add button turns off, without moving anything.
 */

let out: ReadonlySet<string> = new Set();
const subs = new Set<() => void>();

/** Takes the runtime answer as it came (never trusted): only short strings, at most 500. */
export function setSoldOut(keys: unknown): void {
  const next = new Set(Array.isArray(keys) ? keys.filter((k): k is string => typeof k === "string" && k.length <= 64).slice(0, 500) : []);
  if (next.size === out.size && [...next].every((k) => out.has(k))) return;
  out = next;
  subs.forEach((f) => f());
}

export const soldOutNow = (): ReadonlySet<string> => out;

export function onSoldOut(fn: () => void): () => void {
  subs.add(fn);
  return () => subs.delete(fn);
}

/**
 * Whether this item is sold out now. Empty while prerendering and while the page hydrates (the
 * runtime answer is fetched after), so pages match their baked HTML; the same reader serves both.
 */
export function useSoldOut(key: string | undefined): boolean {
  const read = () => Boolean(key && out.has(key));
  return useSyncExternalStore(onSoldOut, read, read);
}

export const SOLD_OUT: Record<Lang, string> = { en: "Sold out", am: "አልቋል" };

/**
 * Put on the element that shows the price: the price is hidden in place (its space kept) and the
 * label drawn over it (design.css `[data-sold-out]`), so nothing on the page moves.
 */
export function soldOutMark(soldOut: boolean, lang: Lang): { "data-sold-out"?: string } {
  return soldOut ? { "data-sold-out": SOLD_OUT[lang] } : {};
}
