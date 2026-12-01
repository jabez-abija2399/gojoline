// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { act, createElement } from "react";
import { createRoot, hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { App } from "@/templates/site/src/App";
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
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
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
    const problems: unknown[] = [];
    const errors: unknown[] = [];
    const log = console.error;
    console.error = (...a: unknown[]) => void errors.push(a);
    try {
      await act(async () => {
        hydrateRoot(container, createElement(App, { site: data, page: data.pages[0]!, lang }), { onRecoverableError: (e) => void problems.push(e) });
      });
    } finally {
      console.error = log;
    }
    expect(problems).toEqual([]);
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

  it("keeps the list when React renders the page afresh (a mismatch elsewhere on the page)", async () => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const raw = JSON.parse(readFileSync("templates/site/presets/cafe.json", "utf8")) as Site;
    raw.pages[0]!.sections = [{ type: "reviews", id: "fresh", heading: { en: "What our customers say" } }];
    const full = withReviews(raw, shown, REVIEW_WORDS);
    const container = document.createElement("div");
    container.innerHTML = renderToString(createElement(App, { site: full, page: full.pages[0]!, lang: "en" }));
    document.body.appendChild(container);
    const data = reviewsForPage(full, "en");
    await act(async () => {
      createRoot(container).render(createElement(App, { site: data, page: data.pages[0]!, lang: "en" }));
    });
    expect(container.querySelectorAll(".review-list > li")).toHaveLength(8);
    expect(container.textContent).toContain("Review words 7");
    container.remove();
  });
});
