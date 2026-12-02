import { readFileSync } from "node:fs";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { App } from "../src/App";
import { averageOf, bakedReviews, cleanShown, EMPTY_SHOWN, initials, MAX_SHOWN, pageReviews, reviewsForPage, withReviews } from "../src/lib/reviews";
import { REVIEW_WORDS } from "../src/lib/review-words";
import { siteSchema } from "../src/lib/schema";
import type { Lang, ReviewsSection, ReviewsShown, Site } from "../src/lib/types";
import { sectionRegistry } from "../src/sections/registry";
import { onlyUsedStyles } from "../scripts/only-used-styles";

const preset = (name: string) => JSON.parse(readFileSync(`presets/${name}.json`, "utf8")) as Site;
const section: ReviewsSection = { type: "reviews", heading: { en: "What our customers say", am: "ደንበኞቻችን የሚሉት" } };
const shown: ReviewsShown = {
  items: [
    { name: "Abebe K.", rating: 5, text: "The best macchiato on Bole Road.", date: "2026-11-30", dates: { en: "30 November 2026", am: "ኅዳር 21 ቀን 2019 ዓ.ም." }, lang: "en", reply: "Thank you, Abebe!" },
    { name: "S. T.", text: "ጥሩ ቡና።", date: "2026-11-20", lang: "am" },
    { name: "Hana", rating: 4, text: "Friendly <b>people</b>", date: "2026-11-02" },
  ],
  count: 12,
  rated: 9,
  average: 4.6,
};
/** The café with a reviews section, as src/site.ts makes it (the baked reviews, or none as in the preview, and the section's words). */
function cafe(withShown?: ReviewsShown): Site {
  const site = preset("cafe");
  site.pages[0]!.sections.splice(-1, 0, section);
  return withReviews(site, withShown ?? EMPTY_SHOWN, REVIEW_WORDS);
}
const home = (site: Site, lang: Lang = "en") => renderToString(<App site={site} page={site.pages[0]!} lang={lang} />);

describe("reviews section", () => {
  it("is a valid section with heading only; reviews, ratings or `shown` can't be written into site.json", () => {
    const written = preset("cafe");
    written.pages[0]!.sections.splice(-1, 0, section);
    expect(siteSchema.safeParse(written).success).toBe(true);
    // What the template puts on the section (reviews, words) can't be written into site.json.
    expect(siteSchema.safeParse(cafe(shown)).success).toBe(false);
    const schema = sectionRegistry.reviews.schema;
    expect(schema.safeParse(section).success).toBe(true);
    expect(schema.safeParse({ ...section, words: REVIEW_WORDS }).success).toBe(false);
    expect(schema.safeParse({ ...section, shown }).success).toBe(false);
    expect(schema.safeParse({ ...section, items: [{ quote: { en: "Great" }, name: "Me" }] }).success).toBe(false);
    expect(schema.safeParse({ ...section, rating: 5 }).success).toBe(false);
  });

  it("can't share its anchor with another section on the page (a message the AI can act on)", () => {
    const site = cafe();
    const t = site.pages[0]!.sections.find((s) => s.type === "testimonials")!;
    expect(t.id).toBe("testimonials");
    (t as { id?: string }).id = "reviews";
    const r = siteSchema.safeParse(site);
    expect(r.success).toBe(false);
    expect(r.error?.issues.map((i) => i.message).join("\n")).toContain('Two sections on the page / are both called “reviews” (the testimonials and the reviews section): rename one by giving it another "id" (a reviews section without an id takes "reviews")');
  });

  it("shows approved reviews, their average, replies and the trust line in English", () => {
    const html = home(cafe(shown));
    expect(html).toContain("The best macchiato on Bole Road.");
    expect(html).toContain("4.6 out of 5");
    // Labelled honestly: the average of every rating, hidden reviews' too.
    expect(html).toContain("Average of 9 ratings");
    expect(html).toContain("Reply from Bole Buna House");
    expect(html).toContain("Thank you, Abebe!");
    expect(html).toContain("Reviews are from customers; Bole Buna House chooses which ones show here. The average counts the ratings of approved and hidden reviews.");
    expect(html).toContain('aria-label="5 out of 5 stars"');
    // Each rating visible as a number too, with empty stars as outlines; the look styles the cards.
    expect(html).toContain("4/5");
    expect(html).toContain('<span aria-hidden="true" class="text-muted">☆</span>');
    expect(html).toContain('class="review-list grid items-start');
    // Short reviews keep their own height (no stretched cards).
    expect(html).toContain('class="review flex flex-col gap-3 rounded-site');
    expect(html).toContain("30 November 2026");
    // Escaped like any text, never markup.
    expect(html).toMatch(/Friendly &lt;b(&gt;|>)people&lt;\/b(&gt;|>)/);
    expect(html).toContain("Write a review");
  });

  it("in Amharic: its own words and the Ethiopian date", () => {
    const html = home(cafe(shown), "am");
    expect(html).toContain("ግምገማ ይጻፉ");
    expect(html).toContain("ግምገማዎቹ ከደንበኞች የመጡ ናቸው");
    expect(html).toContain("4.6 ከ5");
    expect(html).toContain('aria-label="5 ከ5 ኮከቦች"');
    expect(html).toContain("ኅዳር 21 ቀን 2019 ዓ.ም.");
    expect(html).not.toContain("Write a review");
  });

  it("with no approved reviews (or none baked, as in the preview) it invites the first one in a card with the button, and shows no average", () => {
    for (const site of [cafe(), cafe(EMPTY_SHOWN)]) {
      const html = home(site);
      expect(html).toMatch(/<div class="flex max-w-xl[^"]*border[^"]*"><p>No reviews yet\. Be the first to write one\.<\/p><button[^>]*>Write a review<\/button><\/div>/);
      expect(html).not.toContain("out of 5");
      expect(html).not.toContain("The average counts");
    }
  });

  it("no average under 3 rated reviews", () => {
    const html = home(cafe({ ...shown, rated: 2, average: null }));
    expect(html).not.toContain("out of 5</span>");
  });

  it("shows the newest 6 first, the rest behind “Show all reviews” (already in the page)", () => {
    const many: ReviewsShown = { items: Array.from({ length: 8 }, (_, i) => ({ name: `N${i}`, text: `Review number ${i}`, date: "2026-11-01" })), count: 8, rated: 0, average: null };
    const html = home(cafe(many));
    // All in the prerendered list; past the sixth hidden until "Show all".
    expect(html).toContain("Review number 7");
    expect(html.replaceAll("&gt;", ">")).toContain('<div data-reviews-list="true" class="[&amp;>ul>li:nth-child(n+7)]:hidden"><ul role="list" class="review-list');
    expect(html).toContain("Show all 8 reviews");
    expect(home(cafe(shown))).not.toContain("Show all");
  });

  it("a page's data has the section's words in its language only, and no reviews (the list is in the page once)", () => {
    const data = reviewsForPage(cafe(shown), "am");
    const s = data.pages[0]!.sections.find((x) => x.type === "reviews") as ReviewsSection;
    expect(s.shown).toEqual({ items: [], listed: 3, count: 12, rated: 9, average: 4.6 });
    expect(Object.keys(s.words ?? {})).toEqual(["am"]);
    expect(JSON.stringify(data)).not.toMatch(/Friendly|Abebe/);
    // Rendered from that data (as the browser hydrates), the section keeps the same frame and button.
    // (an empty box the browser leaves holding the prerendered list).
    const html = home(data, "am");
    expect(html.replaceAll("&gt;", ">")).toContain('<div data-reviews-list="true" class="[&amp;>ul>li:nth-child(n+7)]:hidden"></div>');
    expect(html).not.toContain("No reviews yet");
    expect(html).toContain("4.6 ከ5");
    expect(html).toContain("ግምገማ ይጻፉ");
  });

  it("the page script carries no review words or calendar: they come with the page", () => {
    const src = readFileSync("src/sections/Reviews.tsx", "utf8");
    expect(src).not.toMatch(/from "\.\.\/lib\/(posts|review-words|reviews)"|write: "/);
  });

  it("is never marked up for search engines: the page's data names the business only", async () => {
    const { render } = await import("../src/entry-server");
    const page = render("/");
    expect(page?.head).toContain("application/ld+json");
    const ld = /<script type="application\/ld\+json">([^<]*)<\/script>/.exec(page?.head ?? "")?.[1] ?? "";
    expect(ld).not.toMatch(/review|rating/i);
  });
});

describe("baked reviews", () => {
  it("keeps only known fields, cut to their limits, at most 30, and drops broken ones", () => {
    const many = Array.from({ length: 40 }, (_, i) => ({ name: `N${i}`, text: "x".repeat(700), date: "2026-11-01", rating: 9, extra: "no", lang: "fr" }));
    const c = cleanShown({ items: [{ name: "", text: "x", date: "2026-11-01" }, { name: "a", text: "b", date: "yesterday" }, ...many], count: 5, rated: 1, average: 4 });
    expect(c.items).toHaveLength(MAX_SHOWN);
    expect(c.items[0]).toEqual({ name: "N0", text: "x".repeat(600), date: "2026-11-01" });
    expect(c.count).toBe(MAX_SHOWN);
    // An average needs 3 rated reviews.
    expect(c.average).toBeNull();
    expect(cleanShown({ items: [], count: 10, rated: 3, average: 4.44 }).average).toBe(4.4);
    expect(cleanShown({ items: [], count: 10, rated: 3, average: 9 }).average).toBeNull();
    // Hidden reviews' ratings count too: more ratings than approved reviews is fine.
    expect(cleanShown({ items: [], count: 2, rated: 7, average: 3.1 })).toMatchObject({ count: 2, rated: 7, average: 3.1 });
    expect(cleanShown("nope")).toEqual(EMPTY_SHOWN);
    expect(bakedReviews("{not json")).toEqual(EMPTY_SHOWN);
    expect(bakedReviews(undefined)).toEqual(EMPTY_SHOWN);
    expect(bakedReviews(JSON.stringify(shown))).toEqual(shown);
  });

  it("go into every reviews section and nowhere else", () => {
    const site = withReviews(cafe(), shown);
    expect(pageReviews(site.pages[0]!.sections)).toEqual(shown);
    const plain = preset("cafe");
    expect(withReviews(plain, shown)).toBe(plain);
    expect(pageReviews(plain.pages[0]!.sections)).toBeNull();
  });

  it("initials and averages", () => {
    expect(initials("abebe kebede")).toBe("A. K.");
    expect(initials("ሰላም ታደሰ")).toBe("ሰ. ታ.");
    expect(initials("  ")).toBe("?");
    expect(averageOf([5, 4])).toBeNull();
    expect(averageOf([5, 4, 4])).toBe(4.3);
  });
});

describe("sites without a reviews section", () => {
  it("get an empty stand-in for the section (its form and API code never load)", () => {
    const plugin = onlyUsedStyles() as unknown as { load: (this: { addWatchFile: () => void }, id: string) => string | null };
    const ctx = { addWatchFile: () => undefined };
    // The starter site (src/site.json) has no reviews section.
    expect(plugin.load.call(ctx, `${process.cwd()}/src/sections/Reviews.tsx`)).toBe("export function Reviews() { return null; }");
  });
});
