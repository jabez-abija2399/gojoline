import { readFileSync } from "node:fs";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { App } from "../src/App";
import { siteSchema } from "../src/lib/schema";
import type { Lang, Section, Site } from "../src/lib/types";
import { sectionComponents } from "../src/sections/components";
import { BLOCKS, BLOCK_IDS, SECTION_TYPES, sectionRegistry, type StarterContext } from "../src/sections/registry";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
const preset = (id: string) => JSON.parse(read(`../presets/${id}.json`)) as Site;

/** The `type: "..."` of every interface in types.ts that the Section union lists. */
function typesInTypesTs(): string[] {
  const src = read("../src/lib/types.ts");
  const union = /export type Section =([^;]+);/.exec(src)![1]!.split("|").map((s) => s.trim()).filter(Boolean);
  return union.map((name) => {
    const body = new RegExp(`export interface ${name} \\{([\\s\\S]*?)\\n\\}`).exec(src)?.[1] ?? "";
    return /\btype: "([a-z]+)";/.exec(body)?.[1] ?? `missing:${name}`;
  });
}

const LANGS: Lang[][] = [["en"], ["am"], ["en", "am"], ["am", "en"]];
const ctx = (languages: Lang[], hasAddress = false): StarterContext => ({ languages, today: "2026-12-01", hasAddress });

/** Every Text-shaped object in a value: `{ en?, am? }`. */
function texts(v: unknown, out: Record<string, unknown>[] = []): Record<string, unknown>[] {
  if (Array.isArray(v)) v.forEach((x) => texts(x, out));
  else if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    const keys = Object.keys(o);
    if (keys.length > 0 && keys.every((k) => k === "en" || k === "am")) out.push(o);
    else Object.values(o).forEach((x) => texts(x, out));
  }
  return out;
}

const strings = (v: unknown): string[] => (typeof v === "string" ? [v] : Array.isArray(v) ? v.flatMap(strings) : v && typeof v === "object" ? Object.values(v).flatMap(strings) : []);

describe("section registry", () => {
  it("has an entry, a schema and a component for every section type in types.ts, and nothing else", () => {
    const declared = typesInTypesTs();
    expect(declared.filter((t) => t.startsWith("missing:"))).toEqual([]);
    expect([...SECTION_TYPES].sort()).toEqual([...declared].sort());
    for (const type of SECTION_TYPES) {
      const entry = sectionRegistry[type];
      expect(entry.type).toBe(type);
      expect(typeof entry.schema.safeParse).toBe("function");
      expect(typeof sectionComponents[type]).toBe("function");
      expect(entry.meta.name.en && entry.meta.name.am && entry.meta.purpose.en && entry.meta.purpose.am).toBeTruthy();
    }
    expect(Object.keys(sectionComponents).sort()).toEqual([...SECTION_TYPES].sort());
  });

  it("every section type is in TEMPLATE.md's Sections table (the guide the AI reads)", () => {
    const md = read("../TEMPLATE.md");
    const table = md.slice(md.indexOf("## Sections"), md.indexOf("\n## ", md.indexOf("## Sections") + 1));
    const rows = [...table.matchAll(/^\| `([a-z]+)` \|/gm)].map((m) => m[1]).filter((t) => t !== "type");
    expect([...rows].sort()).toEqual([...SECTION_TYPES].sort());
  });

  it("block ids are unique, and the blocks the builder promises are there", () => {
    expect(new Set(BLOCK_IDS).size).toBe(BLOCK_IDS.length);
    for (const id of ["faq", "pay", "posts", "testimonials", "gallery", "team", "pricing", "stats", "steps", "cta", "contact", "map", "schedule"]) expect(BLOCK_IDS).toContain(id);
  });

  describe.each(BLOCKS.map((b) => [b.id, b] as const))("block %s", (_id, block) => {
    it.each(LANGS.map((l) => [l.join("+"), l] as const))("starter is a valid section in %s, written in exactly those languages", (_name, languages) => {
      const section = block.starter(ctx(languages));
      expect(sectionRegistry[section.type].meta.blocks.map((b) => b.id)).toContain(block.id);
      expect(sectionRegistry[section.type].schema.safeParse(section).success).toBe(true);
      // The whole site stays valid with it on the home page, before the last section.
      const site = preset("cafe");
      site.languages = languages;
      // The café already has testimonials: a second one gets its own anchor, as the builder gives it (lib/template/blocks.ts).
      site.pages[0]!.sections.splice(-1, 0, section.type === "testimonials" ? { ...section, id: "testimonials-2" } : section);
      const parsed = siteSchema.safeParse(site);
      expect(parsed.success, JSON.stringify(parsed.error?.issues.slice(0, 3))).toBe(true);
      for (const t of texts(section)) expect(Object.keys(t).sort()).toEqual([...languages].sort());
    });

    it("starter content is placeholders to fill, never made-up facts", () => {
      // The template's convention: [bracketed] text, which stops publishing until it is replaced.
      const all = strings(block.starter(ctx(["en", "am"])));
      // Customer reviews has nothing to fill: its only words are a heading, and its reviews come from customers.
      if (block.id !== "reviews") expect(all.some((s) => /\[[^\]\n]{2,40}\]/.test(s))).toBe(true);
      for (const s of all) for (const m of s.matchAll(/\[([^\]]*)\]/g)) expect(m[1]!.length, m[0]).toBeLessThanOrEqual(40);
      // No invented numbers (phones, prices, counts); a news post's date is today.
      expect(all.filter((s) => s !== "2026-12-01").join(" ")).not.toMatch(/lorem|ipsum|\d{3}/i);
    });

    it("renders in English and Amharic", () => {
      for (const lang of ["en", "am"] as const) {
        const site = preset("cafe");
        const before = renderToString(<App site={site} page={site.pages[0]!} lang={lang} />);
        const page = { ...site.pages[0]!, sections: [...site.pages[0]!.sections, block.starter(ctx(["en", "am"]))] };
        const html = renderToString(<App site={site} page={page} lang={lang} />);
        expect(html.length).toBeGreaterThan(before.length);
      }
    });
  });

  it("a map starter asks for the place only when the business has no address", () => {
    const map = BLOCKS.find((b) => b.id === "map")!;
    expect((map.starter(ctx(["en"], true)) as Extract<Section, { type: "map" }>).query).toBeUndefined();
    expect((map.starter(ctx(["am"], false)) as Extract<Section, { type: "map" }>).query).toMatch(/^\[.+\]$/);
  });
});
