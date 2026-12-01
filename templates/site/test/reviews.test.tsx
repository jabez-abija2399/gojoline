import { readFileSync } from "node:fs";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { App } from "../src/App";
import { averageOf, bakedReviews, cleanShown, EMPTY_SHOWN, initials, MAX_SHOWN, pageReviews, reviewsLd, withReviews } from "../src/lib/reviews";
import { siteSchema } from "../src/lib/schema";
import type { Lang, ReviewsSection, ReviewsShown, Site } from "../src/lib/types";
import { sectionRegistry } from "../src/sections/registry";
import { onlyUsedStyles } from "../scripts/only-used-styles";

const preset = (name: string) => JSON.parse(readFileSync(`presets/${name}.json`, "utf8")) as Site;
const section: ReviewsSection = { type: "reviews", heading: { en: "What our customers say", am: "ደንበኞቻችን የሚሉት" } };
const shown: ReviewsShown = {
  items: [
    { name: "Abebe K.", rating: 5, text: "The best macchiato on Bole Road.", date: "2026-11-30", lang: "en", reply: "Thank you, Abebe!" },
    { name: "S. T.", text: "ጥሩ ቡና።", date: "2026-11-20", lang: "am" },
    { name: "Hana", rating: 4, text: "Friendly <b>people</b>", date: "2026-11-02" },
  ],
  count: 12,
  rated: 9,
  average: 4.6,
};
function cafe(withShown?: ReviewsShown): Site {
  const site = preset("cafe");
  site.pages[0]!.sections.splice(-1, 0, section);
  return withShown ? withReviews(site, withShown) : site;
}
const home = (site: Site, lang: Lang = "en") => renderToString(<App site={site} page={site.pages[0]!} lang={lang} />);

describe("reviews section", () => {
  it("is a valid section with heading only; reviews, ratings or `shown` can't be written into site.json", () => {
    expect(siteSchema.safeParse(cafe()).success).toBe(true);
    const schema = sectionRegistry.reviews.schema;
    expect(schema.safeParse(section).success).toBe(true);
    expect(schema.safeParse({ ...section, shown }).success).toBe(false);
    expect(schema.safeParse({ ...section, items: [{ quote: { en: "Great" }, name: "Me" }] }).success).toBe(false);
    expect(schema.safeParse({ ...section, rating: 5 }).success).toBe(false);
  });

  it("shows approved reviews, their average, replies and the trust line in English", () => {
    const html = home(cafe(shown));
    expect(html).toContain("The best macchiato on Bole Road.");
    expect(html).toContain("4.6 out of 5");
    expect(html).toContain("12 reviews");
    expect(html).toContain("Reply from Bole Buna House");
    expect(html).toContain("Thank you, Abebe!");
    expect(html).toContain("Reviews are from customers and approved by Bole Buna House.");
    expect(html).toContain('aria-label="5 out of 5 stars"');
    expect(html).toContain("30 November 2026");
    // Escaped like any text, never markup.
    expect(html).toContain("Friendly &lt;b&gt;people&lt;/b&gt;");
    expect(html).toContain("Write a review");
  });

  it("in Amharic: its own words and the Ethiopian date", () => {
    const html = home(cafe(shown), "am");
    expect(html).toContain("ግምገማ ይጻፉ");
    expect(html).toContain("ግምገማዎቹ ከደንበኞች የመጡ ሲሆን");
    expect(html).toContain("ኅዳር 21 ቀን 2019 ዓ.ም.");
    expect(html).not.toContain("Write a review");
  });

  it("with no approved reviews (or none baked, as in the preview) it invites the first one and shows no average", () => {
    for (const site of [cafe(), cafe(EMPTY_SHOWN)]) {
      const html = home(site);
      expect(html).toContain("No reviews yet. Be the first to write one.");
      expect(html).not.toContain("out of 5");
    }
  });

  it("no average under 3 rated reviews", () => {
    const html = home(cafe({ ...shown, rated: 2, average: null }));
    expect(html).not.toContain("out of 5</span>");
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

describe("review data for search engines", () => {
  it("marks up exactly the baked reviews, with an AggregateRating only from 3 rated ones", () => {
    const ld = reviewsLd(shown);
    expect(ld.aggregateRating).toEqual({ "@type": "AggregateRating", ratingValue: 4.6, bestRating: 5, worstRating: 1, ratingCount: 9, reviewCount: 12 });
    const reviews = ld.review as Record<string, unknown>[];
    expect(reviews).toHaveLength(3);
    expect(reviews[0]).toEqual({ "@type": "Review", author: { "@type": "Person", name: "Abebe K." }, datePublished: "2026-11-30", reviewBody: "The best macchiato on Bole Road.", inLanguage: "en", reviewRating: { "@type": "Rating", bestRating: 5, worstRating: 1, ratingValue: 5 } });
    // No rating: no reviewRating.
    expect(reviews[1]).not.toHaveProperty("reviewRating");
    expect(reviewsLd({ ...shown, rated: 2, average: null })).not.toHaveProperty("aggregateRating");
    expect(reviewsLd(EMPTY_SHOWN)).toEqual({});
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
