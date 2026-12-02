// @vitest-environment jsdom
import { readdirSync, readFileSync } from "node:fs";
import { act } from "preact/test-utils";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { App } from "@/templates/site/src/App";
import RoastSteps from "@/templates/site/test/fixtures/custom-sample";
import { registerCustom, type CustomComponent } from "@/templates/site/src/lib/custom";
import { allPages } from "@/templates/site/src/lib/details";
import { pageDataOf } from "@/templates/site/src/lib/page-data";
// Hydrates as published sites do (Preact), and logs any difference from the prerendered markup.
import { hydrateRoot } from "@/templates/site/src/lib/hydration-check";
import { withItemKeys } from "@/templates/site/src/lib/items";
import { reviewsForPage } from "@/templates/site/src/lib/reviews";
import type { Lang, Site } from "@/templates/site/src/lib/types";

/*
 * Every page of every starter, in both languages, prerendered from the whole site and then hydrated
 * in a DOM from the page's own data (#site-data: its sections, its language), with the renderer
 * published sites use (templates/site/scripts/renderer.ts): no page may hydrate into anything but
 * the markup it arrived with (elements, attributes, styles, text). The same check
 * runs in the browser in the e2e tests (src/lib/hydration-check.ts).
 */

// What jsdom lacks and the site's frame asks for.
window.matchMedia ??= ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, onchange: null, dispatchEvent: () => false })) as typeof window.matchMedia;
globalThis.IntersectionObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
  takeRecords() {
    return [];
  }
} as unknown as typeof IntersectionObserver;

type Sections = Site["pages"][number]["sections"];
const dir = "templates/site/presets/";
const preset = (name: string) => JSON.parse(readFileSync(`${dir}${name}.json`, "utf8")) as Site;
const say = (en: string, am: string) => ({ en, am });

/** The café with what CI's heaviest budget case adds, and the sample special section. */
function heavy(): Site {
  const site = preset("cafe");
  const sections = site.pages[0]!.sections;
  sections.push(
    ...([
      { type: "posts", heading: say("News", "ዜና"), items: [{ title: say("Open on holidays", "በበዓላት ክፍት ነን"), date: "2026-11-30", summary: say("We are open.", "ክፍት ነን።"), body: say("All day.", "ቀኑን ሙሉ።"), tag: say("News", "ዜና") }] },
      { type: "pay", heading: say("How to pay", "እንዴት እንደሚከፍሉ"), methods: [{ kind: "telebirr", account: "0911 223 344", holder: say("Selam Coffee", "ሰላም ቡና") }] },
      { type: "booking", heading: say("Book a table", "ጠረጴዛ ይያዙ"), services: [{ name: say("Table", "ጠረጴዛ"), duration: 60 }] },
      { type: "reviews", heading: say("What our customers say", "ደንበኞቻችን ምን ይላሉ") },
    ] as Sections),
  );
  sections.splice(1, 0, {
    type: "custom",
    id: "roast-steps",
    name: "Roast steps",
    content: {
      heading: say("From bean to cup", "ከፍሬ እስከ ስኒ"),
      intro: say("How we roast every morning", "በየማለዳው እንዴት እንደምንቆላ"),
      steps: [
        { title: say("Pick", "መልቀም"), body: say("Ripe cherries only", "የበሰሉ ፍሬዎች ብቻ") },
        { title: say("Roast", "መቁላት"), body: say("Slowly, by hand", "ቀስ ብሎ፣ በእጅ") },
      ],
      price: { amountMinor: 15000, currency: "ETB" },
      more: say("Show all steps", "ሁሉንም ደረጃዎች አሳይ"),
      less: say("Show fewer", "ጥቂት አሳይ"),
      book: say("Book a tasting", "ቅምሻ ያስይዙ"),
      priceNote: say("Slowly roasted", "ቀስ ብሎ የተቆላ"),
      menu: { label: say("Our menu", "ምናሌያችን"), href: "/menu" },
    },
    fallback: { type: "steps", heading: say("From bean to cup", "ከፍሬ እስከ ስኒ"), items: [{ title: say("Pick", "መልቀም") }] },
  } as Sections[number]);
  return site;
}

registerCustom("roast-steps", RoastSteps as unknown as CustomComponent);

async function hydrateEvery(raw: Site) {
  const site = withItemKeys({ ...raw, languages: ["en", "am"] as Lang[] });
  const problems: string[] = [];
  for (const page of allPages(site)) {
    // The order and booking pages: test/site-early-status.test.tsx.
    if (page.track || page.myBooking) continue;
    for (const lang of site.languages) {
      history.replaceState(null, "", `${lang === "am" ? "/am" : ""}${page.path}`);
      document.body.innerHTML = `<div id="root">${renderToString(createElement(App, { site, page, lang }))}</div>`;
      const container = document.getElementById("root")!;
      const log = console.error;
      console.error = (...a: unknown[]) => void (/Hydration mismatch|Expected a DOM node/.test(a.join(" ")) && problems.push(`${page.path} (${lang}): ${a.join(" ").slice(0, 300)}`));
      let root: ReturnType<typeof hydrateRoot> | undefined;
      try {
        await act(async () => {
          // What the browser gets: the page's data (lib/page-data.ts), as main.tsx finds the page in it.
          const data = reviewsForPage(pageDataOf(site, page.path, lang), lang);
          const own = allPages(data).find((p) => p.path === page.path)!;
          root = hydrateRoot(container, createElement(App, { site: data, page: own, lang }));
        });
        act(() => root?.unmount());
      } finally {
        console.error = log;
      }
    }
  }
  return problems;
}

describe("hydrating the published pages", () => {
  const presets = readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => f.slice(0, -5));
  it.each(presets)("%s: every page hydrates its prerendered markup, in English and Amharic", async (name) => {
    expect(await hydrateEvery(preset(name))).toEqual([]);
  });

  it("the café with posts, pay, booking, reviews and a special section", async () => {
    expect(await hydrateEvery(heavy())).toEqual([]);
  });
});
