import { itemSlug } from "./items";
import type { Text } from "./types";

/**
 * Locked: a bookable service's key, shared with Gojoline's server: its own `id`, else its English
 * (or only) name as a slug ("Haircut" → "haircut", "ጸጉር ቆረጣ" → "ጸጉር-ቆረጣ"). The owner's services
 * in the dashboard get their keys the same way, so a service on the page finds its open times.
 */
export function serviceKey(s: { id?: string; name: Text }): string {
  return s.id || itemSlug(s.name.en ?? "") || itemSlug(s.name.am ?? "") || "service";
}
