import type { ScanIssue } from "@/lib/publish/scan";
import { reviewsLd } from "@/templates/site/src/lib/reviews";
import type { ReviewsShown } from "@/templates/site/src/lib/types";

type Json = Record<string, unknown>;

/** Same JSON whatever the key order. */
function canonical(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonical).join(",")}]`;
  if (v && typeof v === "object") return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonical((v as Json)[k])}`).join(",")}}`;
  return JSON.stringify(v);
}

const typeOf = (o: Json) => (Array.isArray(o["@type"]) ? (o["@type"] as unknown[]).map(String) : [String(o["@type"] ?? "")]);
const LD = /<script\b[^>]*\btype\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script\s*>/gi;
/** Review markup in HTML attributes (microdata, RDFa): the template never writes it. */
const ATTR_MARKUP = /\b(?:itemtype|itemprop|typeof|property|vocab)\s*=\s*["'][^"']*(?:Review|AggregateRating|ratingValue|reviewRating)/i;

/**
 * Review markup for search engines must be exactly the approved reviews this publish baked: every
 * Review, Rating and AggregateRating in the built pages' JSON-LD must be one the site's own code
 * makes from them (templates/site/src/lib/reviews.ts reviewsLd), and nothing marks reviews up any
 * other way. So nothing the AI wrote (a testimonials section, a special section) can claim to be a
 * rated customer review, and a publish never carries reviews other than the approved ones.
 */
export function reviewMarkupIssues(files: { path: string; data: Buffer }[], shown: ReviewsShown | null): ScanIssue[] {
  const expected = shown ? reviewsLd(shown) : {};
  const reviews = new Set(((expected.review as unknown[] | undefined) ?? []).map(canonical));
  const aggregate = expected.aggregateRating ? canonical(expected.aggregateRating) : null;
  const issues: ScanIssue[] = [];
  for (const f of files) {
    if (!f.path.endsWith(".html")) continue;
    const html = f.data.toString("utf8");
    const add = (detail: string) => issues.push({ file: f.path, rule: "review-markup", detail: detail.slice(0, 160) });
    if (ATTR_MARKUP.test(html)) add("review markup in attributes");
    for (const m of html.matchAll(LD)) {
      let doc: unknown;
      try {
        doc = JSON.parse(m[1]!);
      } catch {
        if (/Review|Rating/i.test(m[1]!)) add("unreadable review data");
        continue;
      }
      const walk = (v: unknown): void => {
        if (Array.isArray(v)) return v.forEach(walk);
        if (!v || typeof v !== "object") return;
        const o = v as Json;
        const types = typeOf(o);
        if (types.includes("Review")) {
          if (!reviews.has(canonical(o))) add(`review not approved: ${String(o.reviewBody ?? "").slice(0, 80)}`);
          return;
        }
        if (types.includes("AggregateRating")) {
          if (canonical(o) !== aggregate) add("rating average not from approved reviews");
          return;
        }
        if (types.some((t) => /Rating$/.test(t)) || "ratingValue" in o || "reviewCount" in o || "ratingCount" in o) {
          add("rating outside an approved review");
          return;
        }
        Object.values(o).forEach(walk);
      };
      walk(doc);
    }
  }
  return issues;
}
