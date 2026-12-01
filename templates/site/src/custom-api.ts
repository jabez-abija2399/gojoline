import { useEffect, useState } from "react";
import type { CustomSection } from "./lib/types";

/**
 * Everything a custom section (src/custom/<id>.tsx) may use besides React's state hooks. Nothing
 * else is importable there (scripts/custom-check.ts): no network, no storage of its own, no page
 * outside its box. Add to this list only with a decision entry (docs/DECISIONS.md), and keep
 * scripts/custom-check.ts API_EXPORTS and TEMPLATE.md's "Custom sections" in step.
 */

/** The site, page and language, `text(content.x)` for words and `href("/menu")` for links. */
export { useSite } from "./lib/context";
/** A photo (or a drawing in the theme's colours while there is none): `<Picture image={content.photo} />`. */
export { Picture } from "./components/Picture";
/** The section's heading at the right level (h1 or h2), and its label, title and opening line. */
export { SectionTitle, ItemTitle } from "./components/SectionTitle";
export { SectionHead } from "./components/SectionHead";
export { Icon } from "./components/Icon";
/** "Add" to the basket, on sites that take orders (nothing otherwise). */
export { AddToOrder } from "./components/Order";
/** "150 Birr" / "150 ብር" from { amountMinor: 15000, currency: "ETB" }. */
export { formatPrice } from "./lib/i18n";
export type { Text, Image, Link, Price, Lang, IconName } from "./lib/types";

/** What a custom section's component receives: its own content, in the shape it declares. */
export interface CustomProps<C = CustomSection["content"]> {
  content: C;
}

/** The site's button looks (44 px tall, theme colours). */
export const buttons = { primary: "btn btn-primary", outline: "btn btn-outline" } as const;

/** A link to a form section on this page ("booking" → "#booking"): forms are where visitors type. */
export function formHref(formId: string): string {
  return /^[a-z][a-z0-9-]{1,40}$/.test(formId) ? `#${formId}` : "#";
}

const REMEMBER_PREFIX = "gojo-custom:";

/** `false` → boolean, `1` → number: a remembered value can change to any value of its kind. */
type Widen<T> = T extends boolean ? boolean : T extends number ? number : string;

/**
 * State the visitor's choice keeps while they browse this site in this tab (an open tab, a
 * chosen size). Small values only; stored under the section's own prefix, never elsewhere.
 * Starts with `initial` on the first render, so the prerendered page and the browser agree.
 */
export function useRemembered<T extends string | number | boolean>(key: string, initial: T): [Widen<T>, (value: Widen<T>) => void] {
  const [value, setValue] = useState<Widen<T>>(initial as unknown as Widen<T>);
  const storageKey = `${REMEMBER_PREFIX}${key.slice(0, 40)}`;
  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(storageKey);
      if (saved !== null) {
        const parsed = JSON.parse(saved) as unknown;
        if (typeof parsed === typeof initial) setValue(parsed as Widen<T>);
      }
    } catch {
      // Storage blocked: the choice just isn't kept.
    }
  }, [storageKey, initial]);
  const remember = (next: Widen<T>) => {
    setValue(next);
    try {
      const raw = JSON.stringify(next);
      if (raw.length <= 200) sessionStorage.setItem(storageKey, raw);
    } catch {
      // Storage blocked or full.
    }
  };
  return [value, remember];
}
