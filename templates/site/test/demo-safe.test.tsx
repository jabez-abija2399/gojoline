import { readdirSync, readFileSync } from "node:fs";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
// The demo build's own step (scripts/template-demos.mjs), from the app's scripts folder.
import { demoSafe } from "../../../scripts/demo-safe.mjs";
import { App } from "../src/App";
import { siteSchema } from "../src/lib/schema";
import { orderLinks } from "../src/lib/order-message";
import type { Lang, Site } from "../src/lib/types";

const ids = readdirSync(new URL("../presets/", import.meta.url)).filter((f) => f.endsWith(".json")).map((f) => f.slice(0, -5));
const preset = (id: string) => JSON.parse(readFileSync(new URL(`../presets/${id}.json`, import.meta.url), "utf8")) as Site;
const EXAMPLE = /911[\s-]?000[\s-]?000|911000000|example\.com/;
const EXAMPLE_LINK = /href="(tel:[^"]*911000000|https:\/\/(t\.me|wa\.me)\/(yourbusiness|yourchurch|bolebunahouse)[^"]*|mailto:[^"]*example\.com)"/;

describe("live demos carry no example contacts", () => {
  it.each(ids)("%s: valid, and no example phone, Telegram or email anywhere a visitor could tap", (id) => {
    const original = preset(id);
    const site = demoSafe(original) as Site;
    expect(siteSchema.safeParse(site).success).toBe(true);
    // The preset itself is left as it was (the builder still starts from it).
    expect(original).toEqual(preset(id));
    // No phone or email for the search-engine data (entry-server's jsonLd reads only these).
    expect(site.business.phone).toBeUndefined();
    expect(site.business.whatsapp).toBeUndefined();
    const { telegram, ...rest } = site.business;
    expect(JSON.stringify({ ...site, business: rest })).not.toMatch(EXAMPLE);
    // A Telegram name stays only where the basket needs one, and is never linked.
    if (telegram) expect(site.ordering?.enabled).toBe(true);
    for (const lang of site.languages as Lang[]) {
      for (const page of site.pages) {
        const html = renderToString(<App site={site} page={page} lang={lang} />);
        expect(html).not.toMatch(EXAMPLE_LINK);
        expect(html).not.toMatch(EXAMPLE);
      }
    }
  });

  it("orders never go to the example number, however it is written", () => {
    for (const whatsapp of ["+251 911 000 000", "0911000000", "0911 000 000", "251911000000"]) expect(orderLinks({ whatsapp }, "hi")).toEqual({});
    expect(orderLinks({ whatsapp: "0911223344" }, "hi").whatsapp).toContain("wa.me/0911223344");
  });

  it.each(ids)("%s: call and chat buttons lead to a section that is there, and the contact section says what an owner's site shows", (id) => {
    const site = demoSafe(preset(id)) as Site;
    const hrefs = JSON.stringify(site.pages).match(/"href":"[^"]*#[^"]*"/g) ?? [];
    for (const raw of hrefs) {
      const href = raw.slice(8, -1);
      if (!href.startsWith("/")) continue;
      const [path, anchor] = href.split("#") as [string, string];
      const page = site.pages.find((p) => p.path === path);
      expect(page, href).toBeDefined();
      expect(page!.sections.some((s) => ("id" in s && s.id === anchor) || (anchor === "contact" && s.type === "contact")), href).toBe(true);
    }
    for (const s of site.pages.flatMap((p) => p.sections)) if (s.type === "contact") expect(s.intro?.en).toContain("On your site: your phone, Telegram and email buttons appear here.");
  });

  it("the shop's Telegram buttons lead to its order form", () => {
    const site = demoSafe(preset("shop")) as Site;
    const links = JSON.stringify(site.pages);
    expect(links).toContain('{"label":{"en":"Order here","am":"እዚህ ይዘዙ"},"href":"/#order"}');
    expect(links).not.toContain("t.me");
  });

  it("replaces a button a section needs with one to the contact page", () => {
    const site = demoSafe(preset("cafe")) as Site;
    const ctas = site.pages.flatMap((p) => p.sections).filter((s) => s.type === "cta");
    expect(ctas.every((s) => s.type === "cta" && !s.primaryAction.href.startsWith("tel:"))).toBe(true);
  });
});
