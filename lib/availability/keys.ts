import { z } from "zod";
import { ITEM_KEY, MAX_ITEM_KEY } from "@/templates/site/src/lib/items";

/** At most this many items marked sold out per site (a day's run-outs are a handful; a big menu has ~100 items). */
export const MAX_SOLD_OUT = 100;

/** One item key as the site template makes it ("macchiato", "garden-suite", "ማኪያቶ"). */
export const itemKey = z.string().min(1).max(MAX_ITEM_KEY).regex(ITEM_KEY);

/** Stored or received keys, checked again: well-formed, unique, capped. */
export function parseItemKeys(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return [...new Set(raw.filter((k): k is string => itemKey.safeParse(k).success))].slice(0, MAX_SOLD_OUT);
}
