import type { CardsSection, MenuSection, Price, Site, Text } from "./types";

/**
 * Locked: one stable key per priced item (menu items and cards), so the owner's "sold out"
 * switches outlive content edits. The key is the item's own `id`, else its card page's slug, else
 * its English (or only) name as a slug: "macchiato", "garden-suite", "ማኪያቶ". The same item shown
 * twice (a favourites card on the home page and the menu) shares its key, so one switch covers
 * both; two items with one name in the same section ("Small" under coffee and under tea) get -2.
 * Worked out from the whole site at build time (each language's page only carries its own words).
 */

/** What a key looks like: also checked by the dashboard and the Data API. */
export const ITEM_KEY = /^[\p{L}\p{M}\p{N}]+(?:-[\p{L}\p{M}\p{N}]+)*$/u;
export const MAX_ITEM_KEY = 64;

/** Lowercase words joined by hyphens, any script ("Macchiato (large)" → "macchiato-large", "ማኪያቶ" → "ማኪያቶ"). */
export function itemSlug(name: string): string {
  return name
    .normalize("NFC")
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, "-")
    .replace(/^-+/, "")
    .slice(0, 60)
    .replace(/-+$/, "");
}

const nameOf = (t: Text) => itemSlug(t.en ?? "") || itemSlug(t.am ?? "") || "item";

/** Plans (the pricing layout) are packages, not stock: they get no key. */
const sellsItems = (s: CardsSection) => s.layout !== "pricing";

/** The site with `key` on every priced menu item and card (a new object; site.json is untouched). */
export function withItemKeys(site: Site): Site {
  return {
    ...site,
    pages: site.pages.map((page) => ({
      ...page,
      sections: page.sections.map((section) => {
        if (section.type === "menu") {
          const used = new Set<string>();
          return { ...section, categories: section.categories.map((c) => ({ ...c, items: c.items.map((it) => (it.price ? { ...it, key: unique(used, it.id ?? nameOf(it.name)) } : it)) })) } satisfies MenuSection;
        }
        if (section.type === "cards" && sellsItems(section)) {
          const used = new Set<string>();
          return { ...section, items: section.items.map((it) => (it.price ? { ...it, key: unique(used, it.id ?? it.detail?.slug ?? nameOf(it.title)) } : it)) } satisfies CardsSection;
        }
        return section;
      }),
    })),
  };
}

/** Two items with one name in the same section ("Small" under coffee and under tea) get -2, -3. */
function unique(used: Set<string>, base: string): string {
  let key = base;
  for (let n = 2; used.has(key); n++) key = `${base}-${n}`;
  used.add(key);
  return key;
}

export interface CatalogItem {
  key: string;
  name: Text;
  price: Price;
  /** The section's heading, and the menu category when there is one: where the owner finds it. */
  section: Text;
  category?: Text;
}

/**
 * Every priced item once, in page order: what the owner can mark sold out. Menus come first, so an
 * item that is also a favourites card is listed under its menu category.
 */
export function catalogItems(site: Site): CatalogItem[] {
  const out = new Map<string, CatalogItem>();
  const sections = withItemKeys(site).pages.flatMap((p) => p.sections);
  for (const s of sections) {
    if (s.type !== "menu") continue;
    for (const c of s.categories) for (const it of c.items) if (it.key && it.price && !out.has(it.key)) out.set(it.key, { key: it.key, name: it.name, price: it.price, section: s.heading, category: c.name });
  }
  for (const s of sections) {
    if (s.type !== "cards" || !sellsItems(s)) continue;
    for (const it of s.items) if (it.key && it.price && !out.has(it.key)) out.set(it.key, { key: it.key, name: it.title, price: it.price, section: s.heading });
  }
  return [...out.values()];
}

/**
 * Keys whose item shows two different prices on the site (a favourites card at one price, the menu
 * at another). An order is charged the menu's price, so a site that takes orders must not show two.
 */
export function priceConflicts(site: Site): { key: string; prices: Price[] }[] {
  const seen = new Map<string, Price[]>();
  const add = (key: string | undefined, price: Price | undefined) => {
    if (!key || !price) return;
    const list = seen.get(key) ?? [];
    if (!list.some((p) => p.amountMinor === price.amountMinor && p.currency === price.currency)) list.push(price);
    seen.set(key, list);
  };
  for (const s of withItemKeys(site).pages.flatMap((p) => p.sections)) {
    if (s.type === "menu") for (const c of s.categories) for (const it of c.items) add(it.key, it.price);
    if (s.type === "cards" && sellsItems(s)) for (const it of s.items) add(it.key, it.price);
  }
  return [...seen].filter(([, prices]) => prices.length > 1).map(([key, prices]) => ({ key, prices }));
}
