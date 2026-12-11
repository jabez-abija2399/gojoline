import { readFileSync, readdirSync, statSync } from "node:fs";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { App } from "../src/App";
import { Picture } from "../src/components/Picture";
import { SiteProvider } from "../src/lib/context";
import { allPages } from "../src/lib/details";
import { withItemKeys } from "../src/lib/items";
import type { Site } from "../src/lib/types";

/** docs/QUALITY.md: the first photo of a page, as a 360 px phone downloads it. */
const BUDGET = 100 * 1024;
/** The sharpest common phone screens: 3 device pixels per CSS pixel. */
const DPR = 3;

const attr = (tag: string, name: string) => new RegExp(`\\s${name}="([^"]*)"`, "i").exec(tag)?.[1]?.replace(/&amp;/g, "&");

/** The slot width a 360 px screen gives the picture, from `sizes` (the first media condition that holds, else the last value). */
function slot(sizes: string | undefined) {
  for (const part of (sizes ?? "100vw").split(",").map((s) => s.trim())) {
    const m = /^\(min-width:\s*(\d+)px\)\s+(.+)$/.exec(part);
    if (m && 360 < Number(m[1])) continue;
    const value = m ? m[2]! : part;
    if (value.endsWith("vw")) return (360 * parseFloat(value)) / 100;
    if (value.endsWith("px")) return parseFloat(value);
    throw new Error(`unexpected sizes value ${value}`);
  }
  return 360;
}

/** The file the phone takes: the narrowest candidate wide enough for the slot at DPR 3, else the widest. */
export function picked(img: string) {
  const src = attr(img, "src")!;
  const set = attr(img, "srcset");
  if (!set) return src;
  const need = slot(attr(img, "sizes")) * DPR;
  const candidates = set
    .split(",")
    .map((c) => c.trim().split(/\s+/))
    .map(([url, w]) => ({ url: url!, w: parseInt(w!, 10) }))
    .sort((a, b) => a.w - b.w);
  return (candidates.find((c) => c.w >= need) ?? candidates.at(-1)!).url;
}

const firstPhoto = (html: string) => /<img\b[^>]*\sfetchpriority="high"[^>]*>/i.exec(html)?.[0];

describe("the first photo a phone downloads", () => {
  const presets = readdirSync("presets").filter((f) => f.endsWith(".json"));

  it.each(presets)("%s: within 100 KB at 360 px", (file) => {
    const site = withItemKeys(JSON.parse(readFileSync(`presets/${file}`, "utf8")) as Site);
    for (const lang of site.languages) {
      const img = firstPhoto(renderToString(<App site={site} page={site.pages[0]!} lang={lang} />));
      if (!img) continue; // a drawing or no picture: nothing to download
      const url = picked(img);
      expect(url).toMatch(/^\/stock\/[a-z0-9-]+\.webp$/);
      expect(statSync(`public${url}`).size, url).toBeLessThanOrEqual(BUDGET);
    }
  });

  it("on any page, no photo asks a 3× phone for more than 800 px (so an owner's 1600 px photo never goes to a phone)", () => {
    let checked = 0;
    for (const file of presets) {
      const site = withItemKeys(JSON.parse(readFileSync(`presets/${file}`, "utf8")) as Site);
      for (const page of allPages(site)) {
        for (const img of renderToString(<App site={site} page={page} lang={site.languages[0]!} />).match(/<img\b[^>]*>/g) ?? []) {
          if (!attr(img, "srcset")) continue;
          checked++;
          expect(slot(attr(img, "sizes")) * DPR, `${file} ${page.path}: ${attr(img, "sizes")}`).toBeLessThanOrEqual(800);
        }
      }
    }
    expect(checked).toBeGreaterThan(100);
  });

  it("is an owner photo's 800 px copy (made within the budget by Gojoline), never the photo itself", () => {
    const site = JSON.parse(readFileSync("presets/cafe.json", "utf8")) as Site;
    const html = renderToString(
      <SiteProvider site={site} page={site.pages[0]!} lang="en">
        <Picture image={{ src: "/images/front-door.webp", alt: { en: "Our door" }, width: 1600, height: 1200 }} priority wide sizes="(min-width: 768px) 100vw, 225px" />
        <Picture image={{ src: "/images/cup.webp", alt: { en: "A cup" }, width: 700, height: 500 }} />
      </SiteProvider>,
    );
    const [hero, card] = html.match(/<img\b[^>]*>/g)!;
    expect(attr(hero!, "srcset")).toBe("/images/front-door.w480.webp 480w, /images/front-door.w800.webp 800w, /images/front-door.webp 1600w");
    expect(picked(hero!)).toBe("/images/front-door.w800.webp");
    // A photo narrower than 800 px is still named past its copies, so a phone never skips them.
    expect(attr(card!, "srcset")).toBe("/images/cup.w480.webp 480w, /images/cup.w800.webp 800w, /images/cup.webp 801w");
    expect(picked(card!)).toBe("/images/cup.w480.webp");
  });
});
