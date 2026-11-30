import { describe, expect, it } from "vitest";
import { allPages, detailPages, detailPath, findBuiltPage } from "../src/lib/details";
import { siteSchema } from "../src/lib/schema";
import { site as base } from "../src/site";
import type { CardItem, Site } from "../src/lib/types";

const card = (title: string, slug?: string): CardItem => ({ title: { en: title }, description: { en: `${title} story` }, ...(slug ? { detail: { slug, blocks: [{ body: { en: "What we did" } }] } } : {}) });
const withWork = (items: CardItem[], layout?: "grid" | "pricing", path = "/work"): Site => ({
  ...base,
  pages: [...base.pages.filter((p) => p.path !== path), { path, title: { en: "Work" }, nav: { en: "Work" }, sections: [{ type: "cards", id: "projects", heading: { en: "Projects" }, layout, items }] }],
});

describe("card detail pages", () => {
  it("gives each card with a detail a page under its own page, linked to the next one", () => {
    const site = withWork([card("Sefer", "sefer"), card("No page"), card("Lomi", "lomi")]);
    const pages = detailPages(site);
    expect(pages.map((p) => p.path)).toEqual(["/work/sefer", "/work/lomi"]);
    expect(pages[0]!.detail).toMatchObject({ at: "projects.0", parent: { path: "/work", anchor: "projects" }, next: { path: "/work/lomi", title: { en: "Lomi" } } });
    expect(pages[1]!.detail!.next?.path).toBe("/work/sefer");
    expect(pages[1]!.detail!.at).toBe("projects.2");
    expect(pages[0]!.description).toEqual({ en: "Sefer story" });
    expect(detailPath("/", "garden-suite")).toBe("/garden-suite");
    expect(allPages(site).length).toBe(site.pages.length + 2);
    expect(findBuiltPage(site, "/work/lomi")?.title).toEqual({ en: "Lomi" });
    expect(findBuiltPage(site, "/work/nope")).toBeUndefined();
  });

  it("a single card page has no next link", () => {
    expect(detailPages(withWork([card("Only", "only")]))[0]!.detail!.next).toBeUndefined();
  });

  it("the schema takes a detail and refuses repeated slugs, clashing addresses, bad slugs and plans", () => {
    expect(siteSchema.safeParse(withWork([card("A", "a"), card("B", "b")])).success).toBe(true);
    expect(siteSchema.safeParse(withWork([card("A", "same"), card("B", "same")])).success).toBe(false);
    expect(siteSchema.safeParse(withWork([card("A", "Bad Slug")])).success).toBe(false);
    expect(siteSchema.safeParse(withWork([card("A", "a")], "pricing")).success).toBe(false);
    expect(siteSchema.safeParse(withWork([card("A", "am")], undefined, "/")).success).toBe(false);
    expect(siteSchema.safeParse(withWork([card("A", "stock")], undefined, "/")).success).toBe(false);
    expect(siteSchema.safeParse(withWork(Array.from({ length: 24 }, (_, i) => card(`P${i}`, `p${i}`)))).success).toBe(true);
    const many = withWork(Array.from({ length: 24 }, (_, i) => card(`P${i}`, `p${i}`)));
    many.pages.push({ path: "/more", title: { en: "More" }, sections: [{ type: "cards", heading: { en: "More" }, items: Array.from({ length: 24 }, (_, i) => card(`Q${i}`, `q${i}`)) }, { type: "cards", heading: { en: "Even more" }, items: [card("Z", "z")] }] });
    expect(siteSchema.safeParse(many).success).toBe(false);
    const clash = withWork([card("A", "work")], undefined, "/");
    clash.pages.push({ path: "/work", title: { en: "Work" }, sections: base.pages[0]!.sections });
    expect(siteSchema.safeParse(clash).success).toBe(false);
  });
});

describe("detail gallery", () => {
  it("fills every row: threes ending in pairs on wide screens, twos with a wide first on phones", async () => {
    const { galleryTile } = await import("../src/sections/Detail");
    for (let n = 1; n <= 12; n++) {
      const tiles = Array.from({ length: n }, (_, i) => galleryTile(i, n).className);
      const md = tiles.map((c) => Number(/md:col-span-(\d)/.exec(c)![1]));
      expect(md.reduce((a, b) => a + b, 0) % 6, `n=${n} wide`).toBe(0);
      const phone = tiles.map((c) => (/(^| )col-span-2/.test(c) ? 2 : 1));
      expect(phone.reduce((a, b) => a + b, 0) % 2, `n=${n} phone`).toBe(0);
    }
    expect(Array.from({ length: 7 }, (_, i) => /md:col-span-(\d)/.exec(galleryTile(i, 7).className)![1]).join("")).toBe("2223333");
  });
});
