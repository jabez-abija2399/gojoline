import { beforeEach, describe, expect, it } from "vitest";
import { MemoryLock } from "@/lib/lock";
import { MemoryProjectStore } from "@/lib/projects/memory-store";
import { MemoryPublishProvider } from "@/lib/providers/publish/memory";
import { MemorySandboxProvider } from "@/lib/providers/sandbox/memory";
import type { SandboxProvider } from "@/lib/providers/sandbox/types";
import { publishSite, type PublishDeps } from "@/lib/publish/service";
import { MemorySiteStore } from "@/lib/sites/memory-store";
import { bakedReviews } from "@/templates/site/src/lib/reviews";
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

const ldBlock = (data: unknown) => `<script type="application/ld+json">${JSON.stringify(data)}</script>`;
const ld = (data: unknown) => `<!doctype html><html><head>${ldBlock(data)}</head><body></body></html>`;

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

  it("refuses a build with any review or rating markup (e.g. testimonials as Review JSON-LD), saying where", async () => {
    const id = await site([testimonials]);
    extraPage = ld({ "@context": "https://schema.org", "@type": "LocalBusiness", name: "Selam", review: [{ "@type": "Review", reviewBody: "Best coffee in town" }] });
    const r = await publishSite(deps, alice, id, "selam");
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error).toBe("review_markup");
    expect(!r.ok && r.issues?.map((i) => [i.rule, i.page])).toEqual([["review-markup", "/more"]]);
  });

  it("refuses two sections with the same anchor before building, saying the page and the name (not a build failure)", async () => {
    const id = await site([{ ...testimonials, id: "reviews" }, reviewsSection]);
    const r = await publishSite(deps, alice, id, "selam");
    expect(r).toMatchObject({ ok: false, error: "anchors", where: { page: "/", section: "reviews" } });
    expect(envs).toHaveLength(0);
  });

  it("bakes approved reviews, and the average counts the ratings of hidden reviews too (not deleted or waiting ones)", async () => {
    const id = await site([reviewsSection]);
    for (const [t, rating] of [["One", 5], ["Two", 5], ["Three", 5], ["Four", 1]] as const) await review(id, t, true, rating);
    await reviews.act("alice", id, 4, "hide");
    await review(id, "Deleted", true, 1);
    await reviews.act("alice", id, 5, "delete");
    await review(id, "Waiting", false, 1);
    expect((await publishSite(deps, alice, id, "selam")).ok).toBe(true);
    const baked = bakedReviews(envs[0]!.VITE_REVIEWS);
    expect(baked.items.map((i) => i.text)).toEqual(["Three", "Two", "One"]);
    // Hiding the 1-star review doesn't lift the average: 5, 5, 5 and 1.
    expect([baked.count, baked.rated, baked.average]).toEqual([3, 4, 4]);
  });
});

describe("review markup check (fails closed)", () => {
  const page = (html: string, path = "index.html") => [{ path, data: Buffer.from(html) }];
  const doc = (head: string, body = "") => `<!doctype html><html><head>${head}</head><body>${body}</body></html>`;
  const issues = (html: string) => reviewMarkupIssues(page(html));

  it("accepts the template's own head, plain business data and review words as text", () => {
    const hydration = `<script type="application/json" id="site-data">{"pages":[{"sections":[{"type":"reviews","shown":{"items":[{"rating":5,"text":"typeof='Review' itemprop=review"}]}}]}]}</script>`;
    const head = `<meta property="og:title" content="Selam"><meta property="og:locale:alternate" content="am_ET"><meta name="twitter:card" content="summary">${hydration}${ldBlock({ "@context": "https://schema.org", "@type": "LocalBusiness", name: "Selam", telephone: "+251911223344" })}`;
    expect(issues(doc(head))).toEqual([]);
    // Review words in the page (escaped by React) are text, not markup: one review can't block every publish.
    expect(issues(doc("", `<section id="reviews"><blockquote>typeof=&#x27;Review&#x27; itemprop=&quot;review&quot; &lt;div itemscope&gt;</blockquote></section>`))).toEqual([]);
    expect(issues(doc("", "<!-- <div itemprop=review> -->"))).toEqual([]);
  });

  it("refuses every way around it the security review listed", () => {
    const cases = [
      // Structured data, however its type is written, that mentions reviews or ratings anywhere.
      `<script type=" application/ld+json">{"@type":"Review"}</script>`,
      `<script type="APPLICATION/LD+JSON ">{"@type":"UserReview"}</script>`,
      `<script type="application/ld&#43;json">{"@type":"CriticReview"}</script>`,
      `<script type=application/ld+json>{"@type":"EmployerAggregateRating"}</script>`,
      ldBlock({ "@type": "https://schema.org/Review" }),
      ldBlock({ "@type": "schema:Review" }),
      ldBlock({ "@context": { s: "https://schema.org/", R: "s:Revi" + "ew" }, "@type": "R" }),
      ldBlock({ "@context": "https://schema.org", "@type": "Organization", "@reverse": { itemReviewed: { "@type": "Thing" } } }),
      `<script type="application/ld+json">{"@type":"\\u0052eview"}</script>`,
      `<script type="application/ld+json">{"@type":"Review", oops</script>`,
      `<script type="text/plain">{"@type":"Review"}</script>`,
      // Microdata and RDFa attributes, however they are written.
      `<div itemscope itemtype="https://schema.org/Rating"><meta itemprop="bestRating" content="5"><meta itemprop="ratingCount" content="9"></div>`,
      `<div itemprop=review>x</div>`,
      `<div ITEMPROP="name">x</div>`,
      `<div/itemprop="review">x</div>`,
      `<span itemprop="&#114;eview">x</span>`,
      `<div vocab="https://schema.org/" typeof="Review"><span property="reviewBody">x</span></div>`,
      `<meta property="og:rating" content="5">`,
      `<meta property="rating" content="5">`,
      `<span property="og:title">x</span>`,
      `<div title="a>b" itemprop="review">x</div>`,
      // Comments that end at once ("<!-->", "<!--->"): what follows is markup.
      `<!--><div itemprop="review">x</div>`,
      `<!---><div itemprop="review">x</div>`,
      // Inside svg and math, title and style are ordinary elements: their contents are markup.
      `<svg><title><script type=application/ld+json>{"@type":"Review"}</script></title></svg>`,
      `<svg><style><div itemprop="review">x</div></style></svg>`,
      `<math><style><span itemprop="review">x</span></style></math>`,
    ];
    for (const html of cases) expect(issues(doc("", html)).length, html).toBeGreaterThan(0);
  });

  it("outside svg, a title's or style's text is never markup", () => {
    expect(issues(`<!doctype html><html><head><title>itemprop="review" <div itemprop=review></title><style>.a{content:"<div itemprop=review>"}</style></head><body><svg><title>Logo</title></svg><p>after</p></body></html>`)).toEqual([]);
  });

  it("says which page and section the markup is in", () => {
    const found = reviewMarkupIssues(page(doc("", `<section id="menu"><div><span itemprop="ratingValue">5</span></div></section><section id="reviews"></section>`), "menu/index.html"));
    expect(found.map((i) => [i.page, i.section])).toEqual([["/menu", "menu"]]);
    const head = reviewMarkupIssues(page(ld({ "@type": "Review" })));
    expect(head.map((i) => [i.page, i.section])).toEqual([["/", undefined]]);
  });
});
