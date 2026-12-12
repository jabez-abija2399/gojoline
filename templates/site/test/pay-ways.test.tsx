import { readFileSync } from "node:fs";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { App } from "../src/App";
import { mergeLive } from "../src/lib/live";
import { pageDataOf } from "../src/lib/page-data";
import { payLine } from "../src/lib/pay-ways";
import { siteSchema } from "../src/lib/schema";
import type { Lang, PaySection, Site } from "../src/lib/types";

const cafe = () => JSON.parse(readFileSync(new URL("../presets/cafe.json", import.meta.url), "utf8")) as Site;
const html = (site: Site, lang: Lang = "en", page = 0) => renderToString(<App site={site} page={site.pages[page]!} lang={lang} />);
const text = (s: string) => s.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&");
// The line keeps each dot on the name before it (a no-break space): written here as " · ".
const line = (s: string) => s.replace(/ ·/g, " ·");
const pay = (kinds: PaySection["methods"][number]["kind"][]): PaySection => ({ type: "pay", heading: { en: "How to pay" }, methods: kinds.map((kind) => ({ kind, account: "0911 223 344", holder: { en: "Selam" }, ...(kind === "other" ? { name: { en: "Zemen Bank" } } : {}) })) });

describe("ways to pay", () => {
  it("says nothing when the owner gave none", () => {
    const site = cafe();
    expect(site.business.payWith).toBeUndefined();
    expect(payLine(site, "en")).toBe("");
    expect(text(html(site))).not.toContain("We accept");
  });

  it("lists the owner's ways in a fixed order, in both languages", () => {
    const site = cafe();
    site.business.payWith = ["cash", "telebirr", "cbe"];
    expect(line(payLine(site, "en"))).toBe("Telebirr · CBE · Cash");
    expect(line(payLine(site, "am"))).toBe("ቴሌብር · ንግድ ባንክ · ጥሬ ገንዘብ");
  });

  it("adds the accounts of a pay section; another bank counts as a bank transfer", () => {
    const site = cafe();
    site.business.payWith = ["cash"];
    site.pages[0]!.sections.push(pay(["awash", "telebirr", "other"]));
    expect(line(payLine(site, "en"))).toBe("Telebirr · Awash Bank · Bank transfer · Cash");
  });

  it("shows in the contact section and the footer", () => {
    const site = cafe();
    site.business.payWith = ["telebirr", "cash"];
    expect(site.pages[0]!.sections.some((s) => s.type === "contact")).toBe(true);
    const en = line(text(html(site)));
    expect(en).toContain("We acceptTelebirr · Cash");
    expect(en).toContain("We accept: Telebirr · Cash");
    expect(line(text(html(site, "am")))).toContain("የክፍያ አማራጮች፦ ቴሌብር · ጥሬ ገንዘብ");
  });

  it("a page's browser data says the same as the server, with the pay section on another page", () => {
    const site = cafe();
    site.business.payWith = ["cash"];
    site.pages.push({ path: "/pay", title: { en: "Pay" }, sections: [pay(["telebirr", "cbe"])] });
    for (const lang of ["en", "am"] as const) {
      const data = pageDataOf(site, "/", lang);
      expect(data.pages.find((p) => p.path === "/pay")!.sections).toEqual([]);
      expect(payLine(data, lang)).toBe(payLine(site, lang));
      expect(html(data, lang)).toBe(html(site, lang));
    }
    expect(line(payLine(site, "en"))).toBe("Telebirr · CBE · Cash");
  });

  it("the owner's dashboard list replaces the site's, an empty one included", () => {
    const site = cafe();
    site.business.payWith = ["card", "cash"];
    expect(payLine(mergeLive(site, { business: { payWith: ["telebirr"] } }), "en")).toBe("Telebirr");
    expect(payLine(mergeLive(site, { business: { payWith: [] } }), "en")).toBe("");
    // Anything the site doesn't know is left out, never shown raw; a list that isn't one is ignored.
    expect(payLine(mergeLive(site, { business: { payWith: ["bitcoin" as never, "cash"] } }), "en")).toBe("Cash");
    expect(payLine(mergeLive(site, { business: { payWith: 5 as never } }), "en")).toBe("");
  });

  it("the schema takes known ways once each", () => {
    const site = cafe();
    const check = (payWith: unknown) => siteSchema.safeParse({ ...site, business: { ...site.business, payWith } }).success;
    expect(check(["telebirr", "cash", "card"])).toBe(true);
    expect(check(["bitcoin"])).toBe(false);
    expect(check(["cash", "cash"])).toBe(false);
  });
});
