import { beforeEach, describe, expect, it } from "vitest";
import { MemoryLock } from "@/lib/lock";
import { MemoryProjectStore } from "@/lib/projects/memory-store";
import { MemoryPublishProvider } from "@/lib/providers/publish/memory";
import { MemorySandboxProvider } from "@/lib/providers/sandbox/memory";
import type { SandboxProvider } from "@/lib/providers/sandbox/types";
import { publishSite, type PublishDeps } from "@/lib/publish/service";
import { MemorySiteStore } from "@/lib/sites/memory-store";
import { bakedReviews, reviewsLd } from "@/templates/site/src/lib/reviews";
import type { ReviewsShown } from "@/templates/site/src/lib/types";
import { bakeReviews } from "./bake";
import { reviewMarkupIssues } from "./markup";
import { MemoryReviewStore } from "./memory-store";

const alice = { id: "alice", verified: true };
const siteJson = (sections: unknown[]) => JSON.stringify({ name: { en: "Selam Coffee" }, pages: [{ path: "/", sections }] });
const reviewsSection = { type: "reviews", heading: { en: "What our customers say" } };
const testimonials = { type: "testimonials", heading: { en: "Kind words" }, items: [{ quote: { en: "Best coffee in town" }, name: "Owner's friend" }] };

let deps: PublishDeps;
let reviews: MemoryReviewStore;
let projects: MemoryProjectStore;
/** What each publish build was given, and extra pages the "build" adds (as a special section could). */
let envs: Record<string, string>[];
let extraPage: string | null;

beforeEach(() => {
  projects = new MemoryProjectStore();
  reviews = new MemoryReviewStore(async (id) => projects.ownerOf(id));
  envs = [];
  extraPage = null;
  const base = new MemorySandboxProvider({});
  const sandboxes: SandboxProvider = {
    open: async (id, files) => {
      const sb = await base.open(id, files);
      const build = sb.buildForPublish.bind(sb);
      sb.buildForPublish = async (env) => {
        envs.push(env);
        const r = await build(env);
        return extraPage ? { ...r, files: [...r.files, { path: "more/index.html", data: Buffer.from(extraPage) }] } : r;
      };
      return sb;
    },
  };
  deps = { store: projects, sites: new MemorySiteStore(), sandboxes, publisher: new MemoryPublishProvider(), lock: new MemoryLock(), appUrl: "https://gojoline.com", reviews: (o, p) => bakeReviews(reviews, o, p) };
});

async function site(sections: unknown[]) {
  const p = await projects.createProject("alice", { name: "Selam Coffee", locale: "en" });
  await projects.addVersion("alice", { projectId: p.id, summary: "v1", files: { "src/site.json": siteJson(sections) } });
  return p.id;
}

async function review(projectId: string, text: string, approve: boolean, rating: number | null = 5) {
  const r = await reviews.submit({ projectId, name: "Abebe", initialsOnly: false, rating, text, lang: "en", contact: "0911223344", senderHash: text, senderDay: "2026-12-01" });
  if (r.ok && approve) await reviews.act("alice", projectId, r.review.seq, "approve");
}

const ld = (data: unknown) => `<!doctype html><html><head><script type="application/ld+json">${JSON.stringify(data)}</script></head><body></body></html>`;

describe("publishing a site with customer reviews", () => {
  it("bakes exactly the approved reviews into the build (never pending or hidden ones, never a contact)", async () => {
    const id = await site([reviewsSection]);
    await review(id, "Approved one", true);
    await review(id, "Still pending", false);
    await review(id, "Hidden one", true);
    await reviews.act("alice", id, 3, "hide");
    expect((await publishSite(deps, alice, id, "selam")).ok).toBe(true);
    const baked = bakedReviews(envs[0]!.VITE_REVIEWS);
    expect(baked.items.map((i) => i.text)).toEqual(["Approved one"]);
    expect(envs[0]!.VITE_REVIEWS).not.toContain("0911223344");
    // Hidden after the first publish: gone from the next one.
    await reviews.act("alice", id, 1, "hide");
    expect((await publishSite(deps, alice, id, "selam")).ok).toBe(true);
    expect(envs[1]!.VITE_REVIEWS).toBeUndefined();
  });

  it("reads no reviews for a site without a reviews section", async () => {
    let asked = 0;
    deps.reviews = async () => {
      asked++;
      return { items: [], count: 0, rated: 0, average: null };
    };
    const id = await site([testimonials]);
    expect((await publishSite(deps, alice, id, "selam")).ok).toBe(true);
    expect(asked).toBe(0);
    expect(envs[0]!.VITE_REVIEWS).toBeUndefined();
  });

  it("refuses a build that marks up reviews nobody approved (e.g. testimonials as Review JSON-LD)", async () => {
    const id = await site([testimonials]);
    extraPage = ld({ "@context": "https://schema.org", "@type": "LocalBusiness", name: "Selam", review: [{ "@type": "Review", author: { "@type": "Person", name: "Owner's friend" }, reviewBody: "Best coffee in town", reviewRating: { "@type": "Rating", ratingValue: 5 } }], aggregateRating: { "@type": "AggregateRating", ratingValue: 4.9, reviewCount: 312 } });
    const r = await publishSite(deps, alice, id, "selam");
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error).toBe("blocked");
    expect(!r.ok && r.issues?.map((i) => i.rule)).toEqual(["review-markup", "review-markup"]);
  });

  it("publishes a build whose review markup is exactly the approved reviews", async () => {
    const id = await site([reviewsSection]);
    for (const t of ["One", "Two", "Three"]) await review(id, t, true, 4);
    const shown = await bakeReviews(reviews, "alice", id);
    extraPage = ld({ "@context": "https://schema.org", "@type": "LocalBusiness", name: "Selam", ...reviewsLd(shown) });
    expect((await publishSite(deps, alice, id, "selam")).ok).toBe(true);
    // One review more than approved: refused.
    extraPage = ld({ "@type": "LocalBusiness", ...reviewsLd({ ...shown, items: [...shown.items, { name: "Fake", text: "Fake praise", date: "2026-12-01", rating: 5 }] }) });
    expect((await publishSite(deps, alice, id, "selam")).ok).toBe(false);
  });
});

describe("review markup check", () => {
  const shown: ReviewsShown = { items: [{ name: "Abebe", rating: 5, text: "Great", date: "2026-12-01" }], count: 3, rated: 3, average: 4.7 };
  const page = (html: string) => [{ path: "index.html", data: Buffer.from(html) }];

  it("accepts exactly the baked reviews and average, in any key order", () => {
    const data = reviewsLd(shown);
    const reordered = { aggregateRating: data.aggregateRating, "@type": "LocalBusiness", review: (data.review as Record<string, unknown>[]).map((r) => Object.fromEntries(Object.entries(r).reverse())) };
    expect(reviewMarkupIssues(page(ld(reordered)), shown)).toEqual([]);
    expect(reviewMarkupIssues(page(ld({ "@type": "LocalBusiness", name: "No reviews" })), null)).toEqual([]);
  });

  it("refuses a changed rating or text, a made-up average, a stray rating, microdata and unreadable review data", () => {
    const data = reviewsLd(shown);
    const review = (data.review as Record<string, unknown>[])[0]!;
    const cases = [
      ld({ review: [{ ...review, reviewRating: { "@type": "Rating", bestRating: 5, worstRating: 1, ratingValue: 4 } }] }),
      ld({ review: [{ ...review, reviewBody: "Great!!!" }] }),
      ld({ aggregateRating: { ...(data.aggregateRating as object), ratingValue: 5 } }),
      ld({ "@type": "Product", ratingValue: 5 }),
      ld({ "@graph": [{ "@type": ["Thing", "Review"], reviewBody: "x" }] }),
      `<div itemscope itemtype="https://schema.org/Review"><span itemprop="reviewBody">x</span></div>`,
      `<script type="application/ld+json">{"@type":"Review", oops</script>`,
    ];
    for (const html of cases) expect(reviewMarkupIssues(page(html), shown).length, html).toBeGreaterThan(0);
    // No reviews baked: any review markup at all is refused.
    expect(reviewMarkupIssues(page(ld({ "@type": "LocalBusiness", ...data })), null).length).toBeGreaterThan(0);
  });
});
