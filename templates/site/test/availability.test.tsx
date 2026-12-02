import { readFileSync } from "node:fs";
import { renderToString } from "react-dom/server";
import { tag, tagRe } from "./markup";
import { afterEach, describe, expect, it } from "vitest";
import { App } from "../src/App";
import { setSoldOut, soldOutNow } from "../src/lib/availability";
import { findBuiltPage } from "../src/lib/details";
import { catalogItems, ITEM_KEY, itemSlug, withItemKeys } from "../src/lib/items";
import { orderReducer, parseSavedOrder, type OrderLine } from "../src/lib/order";
import { siteSchema } from "../src/lib/schema";
import type { CardsSection, MenuSection, Site } from "../src/lib/types";

const preset = (name: string) => JSON.parse(readFileSync(`presets/${name}.json`, "utf8")) as Site;
const cafe = withItemKeys(preset("cafe"));
const menuOf = (site: Site) => site.pages.flatMap((p) => p.sections).find((s): s is MenuSection => s.type === "menu")!;
const cardsOf = (site: Site) => site.pages.flatMap((p) => p.sections).filter((s): s is CardsSection => s.type === "cards");
const html = (site: Site, path: string, lang: "en" | "am" = "en") => renderToString(<App site={site} page={findBuiltPage(site, path)!} lang={lang} />);

afterEach(() => setSoldOut([]));

describe("item keys", () => {
  it("are slugs of the English name, any script, and fit the pattern", () => {
    expect(itemSlug("Caffè latte (large)")).toBe("caffè-latte-large");
    expect(itemSlug("  ማኪያቶ በወተት ")).toBe("ማኪያቶ-በወተት");
    expect(itemSlug("!!!")).toBe("");
    expect(itemSlug("a".repeat(80)).length).toBe(60);
    for (const key of catalogItems(preset("cafe")).map((i) => i.key)) expect(key).toMatch(ITEM_KEY);
  });

  it("put a key on every priced item, shared by the same item on two pages", () => {
    const menu = menuOf(cafe);
    expect(menu.categories[0]!.items.map((i) => i.key)).toEqual(["jebena-buna", "macchiato", "espresso", "caffè-latte", "spris", "spiced-tea", "full-coffee-ceremony"]);
    // The home page's favourites cards point at the same items as the menu.
    expect(cardsOf(cafe)[0]!.items.map((i) => i.key)).toContain("macchiato");
    // Listed once, under its menu category.
    const listed = catalogItems(preset("cafe")).filter((i) => i.key === "macchiato");
    expect(listed).toHaveLength(1);
    expect(listed[0]!.category?.en).toBe("Coffee and tea");
  });

  it("survive edits: price, description and order changes keep them; an own id survives a rename", () => {
    const base = preset("cafe");
    const edited = structuredClone(base);
    const items = menuOf(edited).categories[0]!.items;
    items.reverse();
    items[0]!.price = { amountMinor: 99_00, currency: "ETB" };
    items[0]!.description = { en: "Now bigger" };
    expect(new Set(catalogItems(edited).map((i) => i.key))).toEqual(new Set(catalogItems(base).map((i) => i.key)));
    const named = structuredClone(base);
    const m = menuOf(named).categories[0]!.items[1]!;
    m.id = "macchiato";
    m.name = { en: "Machiato", am: "ማኪያቶ" };
    expect(withItemKeys(named).pages.flatMap((p) => p.sections).find((s): s is MenuSection => s.type === "menu")!.categories[0]!.items[1]!.key).toBe("macchiato");
    expect(siteSchema.safeParse(named).success).toBe(true);
    expect(siteSchema.safeParse({ ...named, pages: named.pages.map((p) => ({ ...p, sections: p.sections.map((s) => (s.type === "menu" ? { ...s, categories: [{ ...s.categories[0]!, items: [{ ...m, id: "Not OK" }] }] } : s)) })) }).success).toBe(false);
  });

  it("number two items with one name in the same section, use a card page's slug, and skip plans", () => {
    const site = preset("cafe");
    const menu = menuOf(site);
    menu.categories[1]!.items[0]!.name = { en: "Macchiato" };
    const keyed = menuOf(withItemKeys(site));
    expect(keyed.categories[1]!.items[0]!.key).toBe("macchiato-2");
    const card: Site = { ...site, pages: [{ ...site.pages[0]!, sections: [
      { type: "cards", heading: { en: "Rooms" }, items: [{ title: { en: "Garden suite" }, price: { amountMinor: 1, currency: "ETB" }, detail: { slug: "the-garden" } }] },
      { type: "cards", layout: "pricing", heading: { en: "Plans" }, items: [{ title: { en: "Gold" }, price: { amountMinor: 1, currency: "ETB" } }] },
    ] }] };
    expect(catalogItems(card).map((i) => i.key)).toEqual(["the-garden"]);
  });
});

describe("sold out on the page", () => {
  it("bakes every item available, then marks sold-out ones over their price and turns Add off", () => {
    const before = html(cafe, "/menu");
    expect(before).not.toContain("data-sold-out");
    setSoldOut(["macchiato", 42, "x".repeat(200)]);
    expect([...soldOutNow()]).toEqual(["macchiato"]);
    const after = html(cafe, "/menu");
    expect(after.match(new RegExp(tag("[a-z]+", { "data-sold-out": true }), "g"))).toHaveLength(1);
    // Real text inside the marked price: screen readers hear "Sold out" and the price.
    expect(after).toMatch(new RegExp(`${tag("[a-z]+", { "data-sold-out": true })}80 Birr.*?<span class="sold-out-label">Sold out<span class="sr-only">, 80 Birr</span></span>`));
    // The dimmed Add stays in place, off, and is left out for screen readers (the label says it).
    expect(after).toMatch(tagRe("button", { type: "button", class: "order-add", disabled: true, "aria-hidden": "true", tabindex: "-1" }));
    // The home page's favourites card for the same item says so too.
    expect(html(cafe, "/").match(new RegExp(tag("[a-z]+", { "data-sold-out": true }), "g"))).toHaveLength(1);
    expect(html(cafe, "/menu", "am")).toContain('<span class="sold-out-label">አልቋል<span class="sr-only">, 80 ብር</span></span>');
  });

  it("marks a sold-out item on a site without ordering, and on a card's own page", () => {
    const plain = withItemKeys({ ...preset("cafe"), ordering: undefined });
    setSoldOut(["espresso"]);
    const out = html(plain, "/menu");
    expect(out).toContain('<span class="sold-out-label">Sold out<span class="sr-only">, 70 Birr</span></span>');
    expect(out).not.toContain("order-add");
    const site = preset("cafe");
    const fav = site.pages[0]!.sections.find((s): s is CardsSection => s.type === "cards")!;
    fav.items[1]!.detail = { slug: "macchiato-cup" };
    const withPage = withItemKeys(site);
    setSoldOut(["macchiato-cup"]);
    // On a card's own page: both the price by the title and the phone bar carry the label.
    expect(html(withPage, "/macchiato-cup").match(/<span class="sold-out-label">Sold out</g)?.length).toBeGreaterThanOrEqual(1);
  });
});

describe("basket", () => {
  const line = (key: string, item?: string): OrderLine => ({ key, ...(item ? { item } : {}), name: key, price: { amountMinor: 100, currency: "ETB" }, qty: 1 });

  it("drops sold-out lines and keeps the rest (same list when nothing changes)", () => {
    const lines = [line("a", "macchiato"), line("b", "espresso"), line("c")];
    expect(orderReducer(lines, { type: "drop", items: new Set(["macchiato"]) }).map((l) => l.key)).toEqual(["b", "c"]);
    expect(orderReducer(lines, { type: "drop", items: new Set(["tea"]) })).toBe(lines);
  });

  it("keeps a saved line's item key, and drops a bad one", () => {
    const saved = JSON.stringify([line("a", "macchiato"), { ...line("b"), item: 7 }, { ...line("c"), item: "y".repeat(65) }]);
    expect(parseSavedOrder(saved).map((l) => l.item)).toEqual(["macchiato", undefined, undefined]);
  });
});
