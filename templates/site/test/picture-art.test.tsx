import { readFileSync } from "node:fs";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Picture } from "../src/components/Picture";
import { SiteProvider } from "../src/lib/context";
import type { Lang, Site } from "../src/lib/types";

const site = JSON.parse(readFileSync("presets/cafe.json", "utf8")) as Site;
const draw = (alt: Record<string, string>, lang: Lang) =>
  renderToString(
    <SiteProvider site={site} page={site.pages[0]!} lang={lang}>
      <Picture image={{ alt }} className="aspect-[4/3]" />
    </SiteProvider>,
  );

describe("a drawing in place of a photo", () => {
  it("is the same from the whole site (prerender) and from a page's data, which keeps only its language (hydration)", () => {
    const alt = { en: "Coffee poured from a jebena", am: "ከጀበና የሚቀዳ ቡና" };
    expect(draw(alt, "am")).toBe(draw({ am: alt.am }, "am"));
    expect(draw(alt, "en")).toBe(draw({ en: alt.en }, "en"));
  });
});
