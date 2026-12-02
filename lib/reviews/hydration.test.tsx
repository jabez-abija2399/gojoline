// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { act } from "preact/test-utils";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { App } from "@/templates/site/src/App";
// Hydrates as published sites do (Preact), and logs any difference from the prerendered markup.
import { hydrateRoot } from "@/templates/site/src/lib/hydration-check";
import { REVIEW_WORDS } from "@/templates/site/src/lib/review-words";
import { reviewsForPage, withReviews } from "@/templates/site/src/lib/reviews";
import type { ReviewsShown, Site } from "@/templates/site/src/lib/types";

const shown: ReviewsShown = {
  items: Array.from({ length: 8 }, (_, i) => ({ name: `Customer ${i}`, text: `Review words ${i}`, date: "2026-11-01", dates: { en: "1 November 2026" }, rating: 5 })),
  count: 8,
  rated: 8,
  average: 5,
};

describe("the reviews list in the browser", () => {
  it.each(["en", "am"] as const)("hydrates from page data without the reviews (%s): no mismatch, the prerendered list stays, Show all shows the rest", async (lang) => {
    // What jsdom lacks and the site's frame asks for.
    window.matchMedia ??= (() => ({ matches: true, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
    (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver ??= class { observe() {} unobserve() {} disconnect() {} };
    // Only the reviews section on the home page: the section is what is checked.
    const raw = JSON.parse(readFileSync("templates/site/presets/cafe.json", "utf8")) as Site;
    raw.pages[0]!.sections = [{ type: "reviews", heading: { en: "What our customers say" } }];
    const full = withReviews(raw, shown, REVIEW_WORDS);
    const page = full.pages[0]!;
    const container = document.createElement("div");
    container.innerHTML = renderToString(createElement(App, { site: full, page, lang }));
    document.body.appendChild(container);
    // What the browser gets (#site-data): no reviews, only how many.
    const data = reviewsForPage(full, lang);
    expect(JSON.stringify(data)).not.toContain("Review words");
    const errors: unknown[] = [];
    const log = console.error;
    console.error = (...a: unknown[]) => void errors.push(a);
    try {
      await act(async () => {
        hydrateRoot(container, createElement(App, { site: data, page: data.pages[0]!, lang }));
      });
    } finally {
      console.error = log;
    }
    expect(errors.filter((e) => /hydrat/i.test(String(e)))).toEqual([]);
    const items = container.querySelectorAll(".review-list > li");
    expect(items).toHaveLength(8);
    expect(container.textContent).toContain("Review words 7");
    const showAll = [...container.querySelectorAll("button")].find((b) => b.textContent === (lang === "en" ? "Show all 8 reviews" : "ሁሉንም 8 ግምገማዎች አሳይ"))!;
    expect(showAll).toBeTruthy();
    await act(async () => {
      showAll.click();
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(container.querySelector(".review-list")?.parentElement?.className).toBe("");
    // The prerendered list is still there after the re-render.
    expect(container.querySelectorAll(".review-list > li")).toHaveLength(8);
    expect([...container.querySelectorAll("button")].some((b) => b.textContent?.startsWith("Show all"))).toBe(false);
    container.remove();
  });

  it("keeps the list when the section's own markup doesn't match and is drawn afresh", async () => {
    const raw = JSON.parse(readFileSync("templates/site/presets/cafe.json", "utf8")) as Site;
    raw.pages[0]!.sections = [{ type: "reviews", id: "fresh", heading: { en: "What our customers say" } }];
    const full = withReviews(raw, shown, REVIEW_WORDS);
    const container = document.createElement("div");
    // The section arrives as another element: Preact draws it anew (React redrew the whole page).
    container.innerHTML = renderToString(createElement(App, { site: full, page: full.pages[0]!, lang: "en" })).replace('<section id="fresh"', '<article id="fresh"').replace(/(<article id="fresh"(?:(?!<\/section>)[\s\S])*)<\/section>/, "$1</article>");
    expect(container.querySelector("article#fresh .review-list")).not.toBeNull();
    document.body.appendChild(container);
    const data = reviewsForPage(full, "en");
    const errors: string[] = [];
    const log = console.error;
    console.error = (...a: unknown[]) => void errors.push(a.join(" "));
    try {
      await act(async () => {
        hydrateRoot(container, createElement(App, { site: data, page: data.pages[0]!, lang: "en" }));
      });
    } finally {
      console.error = log;
    }
    // The check says so (the e2e tests fail on it) ...
    expect(errors.some((e) => /Expected a DOM node of type "section"/.test(e))).toBe(true);
    // ... and the list is kept, in the new section only.
    expect(container.querySelector("article")).toBeNull();
    expect(container.querySelectorAll("section#fresh .review-list > li")).toHaveLength(8);
    expect(container.textContent).toContain("Review words 7");
    container.remove();
  });
});
