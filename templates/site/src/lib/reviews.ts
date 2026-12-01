import type { ReviewsShown, ShownReview, Site } from "./types";

/*
 * Locked: customer reviews as the site shows them. Customers write a review on the site; the owner
 * approves it in Gojoline; approved reviews are baked into the pages at the next publish
 * (VITE_REVIEWS, read only by the prerender and the live preview, never shipped in the page
 * script). Shared with Gojoline's server, which builds and checks what is baked.
 */

/** Newest approved reviews baked into a site. */
export const MAX_SHOWN = 30;
/** An average is shown (and marked up for search engines) only from this many rated reviews. */
export const MIN_RATED = 3;
export const MAX_REVIEW_TEXT = 600;
export const MAX_REVIEW_NAME = 60;
export const MAX_REPLY = 300;

export const EMPTY_SHOWN: ReviewsShown = { items: [], count: 0, rated: 0, average: null };

/** "Abebe Kebede" → "A. K.", "ሰላም" → "ሰ." (customers who asked to show only their initials). */
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean).slice(0, 3);
  return parts.map((p) => `${Array.from(p)[0]!.toUpperCase()}.`).join(" ") || "?";
}

/** The average of 1–5 ratings to one decimal, or null under MIN_RATED of them. */
export function averageOf(ratings: number[], min = MIN_RATED): number | null {
  if (ratings.length < min) return null;
  return Math.round((ratings.reduce((a, b) => a + b, 0) / ratings.length) * 10) / 10;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const cut = (v: unknown, n: number) => (typeof v === "string" ? Array.from(v.trim()).slice(0, n).join("") : "");
const whole = (v: unknown, lo: number, hi: number) => (typeof v === "number" && Number.isInteger(v) && v >= lo && v <= hi ? v : undefined);

/**
 * What a site may show, from anything: only the known fields, cut to their limits, at most
 * MAX_SHOWN, and an average only when there are MIN_RATED rated reviews. Bad input shows nothing.
 */
export function cleanShown(raw: unknown): ReviewsShown {
  if (!raw || typeof raw !== "object") return EMPTY_SHOWN;
  const v = raw as Record<string, unknown>;
  // Read at most a few more than are kept (a bad entry is skipped), never an endless list.
  const items = (Array.isArray(v.items) ? v.items : []).slice(0, MAX_SHOWN * 2).flatMap((x): ShownReview[] => {
    const r = (x ?? {}) as Record<string, unknown>;
    const name = cut(r.name, MAX_REVIEW_NAME);
    const text = cut(r.text, MAX_REVIEW_TEXT);
    const date = typeof r.date === "string" && DAY.test(r.date) ? r.date : "";
    if (!name || !text || !date) return [];
    const rating = whole(r.rating, 1, 5);
    const reply = cut(r.reply, MAX_REPLY);
    return [{ name, text, date, ...(rating ? { rating } : {}), ...(r.lang === "en" || r.lang === "am" ? { lang: r.lang } : {}), ...(reply ? { reply } : {}) }];
  }).slice(0, MAX_SHOWN);
  const count = Math.max(items.length, whole(v.count, 0, 1_000_000) ?? 0);
  const rated = Math.max(items.filter((i) => i.rating).length, whole(v.rated, 0, count) ?? 0);
  const avg = typeof v.average === "number" && v.average >= 1 && v.average <= 5 && rated >= MIN_RATED ? Math.round(v.average * 10) / 10 : null;
  return { items, count, rated, average: avg };
}

/** The baked reviews of this build (prerender and preview only), or none. */
export function bakedReviews(raw: string | undefined): ReviewsShown {
  if (!raw) return EMPTY_SHOWN;
  try {
    return cleanShown(JSON.parse(raw));
  } catch {
    return EMPTY_SHOWN;
  }
}

/** Every reviews section of the site gets the baked reviews (what the owner approved), nothing else. */
export function withReviews(site: Site, shown: ReviewsShown): Site {
  if (!site.pages.some((p) => p.sections.some((s) => s.type === "reviews"))) return site;
  return { ...site, pages: site.pages.map((p) => ({ ...p, sections: p.sections.map((s) => (s.type === "reviews" ? { ...s, shown } : s)) })) };
}

/** The reviews of a page (its first reviews section), or null when it has none. */
export function pageReviews(sections: Site["pages"][number]["sections"]): ReviewsShown | null {
  const s = sections.find((x) => x.type === "reviews");
  return s?.type === "reviews" ? (s.shown ?? EMPTY_SHOWN) : null;
}

const RATING = { "@type": "Rating", bestRating: 5, worstRating: 1 } as const;

/**
 * schema.org review data for search engines: only approved reviews that are baked in, and an
 * AggregateRating only with an average (MIN_RATED rated reviews). Never anything else: the
 * publish check refuses any other review markup (lib/reviews/markup.ts on the server).
 */
export function reviewsLd(shown: ReviewsShown): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (shown.average !== null && shown.rated >= MIN_RATED) out.aggregateRating = { "@type": "AggregateRating", ratingValue: shown.average, bestRating: 5, worstRating: 1, ratingCount: shown.rated, reviewCount: shown.count };
  if (shown.items.length)
    out.review = shown.items.map((r) => ({
      "@type": "Review",
      author: { "@type": "Person", name: r.name },
      datePublished: r.date,
      reviewBody: r.text,
      ...(r.lang ? { inLanguage: r.lang } : {}),
      ...(r.rating ? { reviewRating: { ...RATING, ratingValue: r.rating } } : {}),
    }));
  return out;
}

/** "4.6" (Amharic pages use the same digits); the same on every computer, so hydration matches. */
export const formatAverage = (n: number) => n.toFixed(1);
