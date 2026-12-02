import { readdirSync, readFileSync } from "node:fs";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { lazySectionsModule, SECTION_FILES } from "../scripts/only-used-styles";
import { lazySections } from "../src/sections/lazy";
import { fileOfType, sectionModules, sectionTypesOf } from "../src/sections/files";
import type { CustomSection, Site } from "../src/lib/types";

/*
 * In the browser build every section is its own script, and a page loads only its own sections'
 * scripts before it hydrates. Here the section table is that lazy table (fed with the real
 * components), so these tests render exactly what the browser would.
 */
const lazy = vi.hoisted(() => ({ fresh: () => {}, table: null as unknown as ReturnType<typeof lazySections> }));
vi.mock("../src/sections/components", async (importOriginal) => {
  const real = await importOriginal<typeof import("../src/sections/components")>();
  const { lazySections: make } = await import("../src/sections/lazy");
  const loaders = Object.fromEntries(Object.entries(real.sectionComponents).map(([type, c]) => [type, async () => c]));
  // A new table (nothing loaded) whenever a test asks for one.
  lazy.fresh = () => void (lazy.table = make(loaders));
  lazy.fresh();
  return { ...real, sectionComponents: new Proxy({}, { get: (_, type: string) => lazy.table.sectionComponents[type] }), loadSections: (types: string[]) => lazy.table.loadSections(types) };
});

const { App } = await import("../src/App");
const { loadSections } = await import("../src/sections/components");
const { allPages } = await import("../src/lib/details");
const { withItemKeys } = await import("../src/lib/items");

const preset = (name: string) => withItemKeys(JSON.parse(readFileSync(new URL(`../presets/${name}.json`, import.meta.url), "utf8")) as Site);

describe("the browser build's section table", () => {
  it("draws nothing for a section whose code hasn't loaded, then the section once it has", async () => {
    const loads: string[] = [];
    const Hero = () => <h1>Hero</h1>;
    const table = lazySections({ hero: async () => (loads.push("hero"), Hero), menu: async () => () => <p>Menu</p> });
    const H = table.sectionComponents.hero!;
    expect(renderToString(<H />)).toBe("");
    expect(await table.loadSections(["hero"])).toEqual([]);
    expect(await table.loadSections(["hero", "unknown"])).toEqual([]);
    expect(loads).toEqual(["hero"]);
    const Loaded = table.sectionComponents.hero!;
    expect(renderToString(<Loaded />)).toBe("<h1>Hero</h1>");
    expect(renderToString(<>{(() => { const M = table.sectionComponents.menu!; return <M />; })()}</>)).toBe("");
  });

  it("tries a script that failed once more, and says which still couldn't load (the page then stays as prerendered)", async () => {
    vi.useFakeTimers();
    try {
      let tries = 0;
      const table = lazySections({ hero: async () => () => null, menu: () => Promise.reject(new Error("offline")), faq: () => (++tries === 1 ? Promise.reject(new Error("blip")) : Promise.resolve(() => null)) });
      const result = table.loadSections(["hero", "menu", "faq"]);
      await vi.advanceTimersByTimeAsync(1500);
      expect(await result).toEqual(["menu"]);
      expect(tries).toBe(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps the home page's sections in the page script and makes each other page's section its own script", () => {
    const site = JSON.stringify(preset("cafe"));
    const code = lazySectionsModule(site);
    expect(code).toContain('import { lazySections } from "./lazy.ts";');
    // Home: hero, quote, cards, marquee, tabs, testimonials, form, contact, map, cta.
    expect(code).toContain('import { Hero } from "./Hero.tsx";');
    expect(code).toContain('"map": MapEmbed');
    // Only on /menu, /story or /visit.
    expect(code).toContain('"menu": () => import("./Menu.tsx").then((m) => m.Menu),');
    expect(code).toContain('"gallery": () => import("./Gallery.tsx").then((m) => m.Gallery),');
    // Small sections stay in the page script even if only another page shows them (a script of their own costs more).
    expect(code).toContain('import { Faq } from "./Faq.tsx";');
    expect(code).toContain('import { About } from "./About.tsx";');
    expect(code).not.toContain('import("./Hero.tsx")');
    // Not used at all.
    expect(code).not.toContain("Posts");
    expect(code).not.toContain("Booking");
    expect(code).toContain("export const loadSections = table.loadSections;");
  });

  it("keeps special sections' wrapper (the runtime guard and fallback) in the page script, whatever its size or page", () => {
    const site = preset("cafe");
    site.pages[1]!.sections.push({ type: "custom", id: "x", name: "x", content: {} } as unknown as CustomSection);
    const code = lazySectionsModule(JSON.stringify(site));
    expect(code).toContain('import { Custom } from "./Custom.tsx";');
    expect(code).not.toContain('import("./Custom.tsx")');
  });

  it("keeps every section in when site.json can't be read", () => {
    const code = lazySectionsModule('{"type": "hero", broken');
    expect(code).toContain('import { Hero } from "./Hero.tsx";');
    expect(code).not.toContain("import(");
  });

  it("starts with the eager sections in", () => {
    const Hero = () => <h1>Hero</h1>;
    const table = lazySections({}, { hero: Hero });
    const H = table.sectionComponents.hero!;
    expect(renderToString(<H />)).toBe("<h1>Hero</h1>");
  });
});

describe("the sections a page loads", () => {
  it("are its own sections' types and a special section's fallback, as Vite's manifest names their files", () => {
    const sections = [{ type: "hero" }, { type: "custom", fallback: { type: "steps" } }, { type: "hero" }, { type: "faq" }];
    expect(sectionTypesOf(sections)).toEqual(["hero", "custom", "steps", "faq"]);
    expect(sectionModules(sections)).toEqual(["src/sections/Hero.tsx", "src/sections/Custom.tsx", "src/sections/Steps.tsx", "src/sections/Faq.tsx"]);
    for (const [file, type] of Object.entries(SECTION_FILES)) expect(fileOfType(type)).toBe(file);
  });

  /*
   * What hydration needs: with only the page's own sections loaded, a page renders exactly what it
   * renders with every section loaded (what the prerender drew), on every page of every starter.
   */
  const presets = readdirSync(new URL("../presets/", import.meta.url)).filter((f) => f.endsWith(".json")).map((f) => f.slice(0, -5));
  it.each(presets)("render every page of %s the same with only its own sections loaded", async (name) => {
    const site = preset(name);
    for (const page of allPages(site)) {
      if (page.track || page.myBooking) continue;
      for (const lang of site.languages) {
        lazy.fresh();
        expect(await loadSections(sectionTypesOf(page.sections))).toEqual([]);
        const own = renderToString(<App site={site} page={page} lang={lang} />);
        await loadSections(Object.values(SECTION_FILES));
        expect(renderToString(<App site={site} page={page} lang={lang} />), `${name} ${page.path} ${lang}`).toBe(own);
      }
    }
  });

  it("includes a special section's fallback, drawn when its code isn't there", async () => {
    const site = preset("cafe");
    const custom = { type: "custom", id: "not-loaded", name: "x", content: {}, fallback: { type: "steps", heading: { en: "Our steps" }, items: [{ title: { en: "Pick" } }] } } as unknown as CustomSection;
    site.pages[0]!.sections.splice(1, 0, custom);
    const page = site.pages[0]!;
    expect(sectionTypesOf(page.sections)).toContain("steps");
    lazy.fresh();
    expect(renderToString(<App site={site} page={page} lang="en" />)).not.toContain("Our steps");
    await loadSections(sectionTypesOf(page.sections));
    expect(renderToString(<App site={site} page={page} lang="en" />)).toContain("Our steps");
  });
});
