import { beforeEach, describe, expect, it } from "vitest";
import { makeUser, testDb } from "@/test/db";
import { projects } from "@/lib/db/schema";
import { checkCode } from "./checker";
import { DbCustomReviewStore } from "./db-review";
import { E2E_CUSTOM_CODE } from "./e2e";
import { MemoryCustomReviewStore, reviewGate, reviewHash, reviewPreview, reviewSections, type CustomReview, type CustomReviewStore } from "./review";
import { previewDocument } from "./review-preview";
import { noticeReviewWaiting } from "./review-notify";

const say = (en: string, am: string) => ({ en, am });
const code = "export default function S() {\n  return <p>1</p>;\n}\n";
function files(heading = "How we roast", extra: Record<string, unknown> = {}) {
  const section = { type: "custom", id: "roast-steps", name: "Roast steps", content: { heading: say(heading, "እንዴት"), ...extra }, fallback: { type: "steps", items: [] } };
  return { "src/site.json": JSON.stringify({ pages: [{ path: "/", sections: [{ type: "hero" }, section] }] }), "src/custom/roast-steps.tsx": code };
}
const built = [
  { path: "index.html", data: Buffer.from('<html lang="en"><body><h1>Hi</h1><section id="roast-steps" data-custom="roast-steps" class="custom-section"><h2>How we roast</h2></section><footer></footer></body></html>') },
  { path: "am/index.html", data: Buffer.from('<html lang="am"><body><section id="roast-steps" data-custom="roast-steps"><h2>እንዴት</h2></section></body></html>') },
  { path: "assets/index-1.css", data: Buffer.from(".custom-section{padding:1rem}") },
  { path: "assets/index-1.js", data: Buffer.from("x") },
];

describe("what an approval covers", () => {
  it("is every special section's code, content and fallback; key order doesn't matter", () => {
    const a = reviewSections(files());
    expect(a).toEqual([expect.objectContaining({ id: "roast-steps", name: "Roast steps", code })]);
    const reordered = { ...files(), "src/site.json": JSON.stringify({ pages: [{ sections: [{ type: "hero" }, { fallback: { items: [], type: "steps" }, content: { heading: say("How we roast", "እንዴት") }, name: "Roast steps", id: "roast-steps", type: "custom" }] }] }) };
    expect(reviewHash(reviewSections(reordered))).toBe(reviewHash(a));
    // Any change to the code or the content is a new hash.
    expect(reviewHash(reviewSections(files("How we brew")))).not.toBe(reviewHash(a));
    expect(reviewHash(reviewSections({ ...files(), "src/custom/roast-steps.tsx": code.replace("1", "2") }))).not.toBe(reviewHash(a));
    expect(reviewSections({ "src/site.json": JSON.stringify({ pages: [{ sections: [{ type: "hero" }] }] }) })).toEqual([]);
    expect(reviewSections({ "src/site.json": "{" })).toEqual([]);
  });

  it("previews the rendered section in each language with the site's CSS", () => {
    const p = reviewPreview(built, ["roast-steps"]);
    expect(p.sections[0]!.html.en).toBe('<section id="roast-steps" data-custom="roast-steps" class="custom-section"><h2>How we roast</h2></section>');
    expect(p.sections[0]!.html.am).toContain("እንዴት");
    expect(p.css).toBe(".custom-section{padding:1rem}");
    const doc = previewDocument("<p>x</p>", "a{}</style><script>alert(1)</script>", "am");
    expect(doc).not.toContain("</style><script>");
    expect(doc).toContain("default-src 'none'");
    expect(doc).toContain('lang="am"');
  });

  it("the e2e section passes today's checker", async () => {
    expect(await checkCode(E2E_CUSTOM_CODE)).toEqual([]);
  });
});

describe("reviewGate", () => {
  let store: MemoryCustomReviewStore;
  let told: CustomReview[];
  const input = (f = files()) => ({ projectId: "p1", ownerId: "alice", slug: "selam", files: f, built });
  beforeEach(() => {
    store = new MemoryCustomReviewStore();
    told = [];
  });
  const deps = () => ({ store, waiting: async (r: CustomReview) => void told.push(r) });

  it("has nothing to do without special sections, and refuses without a review store", async () => {
    expect((await reviewGate(deps(), { ...input(), files: { "src/site.json": "{}" } })).gate).toBe("none");
    expect((await reviewGate(undefined, input())).gate).toBe("unavailable");
  });

  it("waits for an admin (told once), then passes that exact version; a change waits again", async () => {
    expect((await reviewGate(deps(), input())).gate).toBe("pending");
    expect((await reviewGate(deps(), input())).gate).toBe("pending");
    expect(told).toHaveLength(1);
    expect(told[0]!.preview.sections[0]!.html.en).toContain("How we roast");
    expect(await store.decide(told[0]!.id, "approved", "admin", null)).toBe("ok");
    expect(await store.decide(told[0]!.id, "rejected", "admin", null)).toBe("already_reviewed");
    expect((await reviewGate(deps(), input())).gate).toBe("approved");
    expect((await reviewGate(deps(), input(files("New words")))).gate).toBe("pending");
    // Admins were emailed about this project less than an hour ago: not again.
    expect(told).toHaveLength(1);
    // An approval belongs to its project.
    expect((await reviewGate(deps(), { ...input(), projectId: "p2" })).gate).toBe("pending");
  });

  it("stays rejected until the code or content changes", async () => {
    await reviewGate(deps(), input());
    await store.decide(told[0]!.id, "rejected", "admin", "asks for money");
    expect((await reviewGate(deps(), input())).gate).toBe("rejected");
    expect((await reviewGate(deps(), input(files("Fixed")))).gate).toBe("pending");
  });

  it("keeps one open request per project: a newer one supersedes the older (its preview dropped); going back reopens it", async () => {
    await reviewGate(deps(), input());
    const first = (await store.pending(10))[0]!;
    await reviewGate(deps(), input(files("Second")));
    expect((await store.pending(10)).map((r) => r.id)).not.toContain(first.id);
    expect(await store.countPending()).toBe(1);
    expect(await store.get(first.id)).toMatchObject({ status: "superseded", preview: { sections: [], css: "" } });
    expect(await store.decide(first.id, "approved", "admin", null)).toBe("already_reviewed");
    // The owner goes back to the first version: its request opens again, with a fresh preview.
    expect((await reviewGate(deps(), input())).gate).toBe("pending");
    expect(await store.get(first.id)).toMatchObject({ status: "pending" });
    expect((await store.get(first.id))!.preview.sections[0]!.html.en).toContain("How we roast");
    expect(await store.countPending()).toBe(1);
  });

  it("emails admins about a project at most once an hour", async () => {
    await reviewGate(deps(), input());
    await reviewGate(deps(), input(files("Second")));
    expect(told).toHaveLength(1);
    // An hour later, a new request is told again.
    await store.markNotified(told[0]!.id, new Date(Date.now() - 61 * 60_000));
    await reviewGate(deps(), input(files("Third")));
    expect(told).toHaveLength(2);
  });

  it("emails admins with a link to the list", async () => {
    const sent: { to: string; subject: string; text: string; html: string }[] = [];
    await reviewGate({ store, waiting: (r) => noticeReviewWaiting({ email: { send: async (m) => void sent.push(m) }, appUrl: "https://gojoline.com", adminEmails: ["a@x.co", "b@x.co"] }, r) }, input());
    expect(sent.map((m) => m.to)).toEqual(["a@x.co", "b@x.co"]);
    expect(sent[0]!.text).toContain("https://gojoline.com/en/admin?tab=special");
    expect(sent[0]!.subject).toContain("selam");
    // Names the owner chose never reach the admins' inbox.
    expect(sent[0]!.text).not.toContain("Roast steps");
    expect(sent[0]!.html).not.toContain("Roast steps");
  });
});

describe("DbCustomReviewStore", () => {
  it("keeps one request per project and hash, and decides each once", async () => {
    const db = await testDb();
    await makeUser(db, "alice");
    const [p] = await db.insert(projects).values({ ownerId: "alice", name: "Selam", locale: "en" }).returning();
    const store: CustomReviewStore = new DbCustomReviewStore(db);
    const req = { projectId: p!.id, ownerId: "alice", slug: "selam", hash: "h1", sections: reviewSections(files()), preview: reviewPreview(built, ["roast-steps"]) };
    const first = await store.request(req);
    expect(first.created).toBe(true);
    expect((await store.request(req)).created).toBe(false);
    expect(await store.countPending()).toBe(1);
    expect((await store.pending(10))[0]).toMatchObject({ id: first.review.id, status: "pending", sections: [expect.objectContaining({ code })] });
    expect(await store.decide(first.review.id, "approved", "admin", "fine")).toBe("ok");
    expect(await store.decide(first.review.id, "rejected", "admin", null)).toBe("already_reviewed");
    expect(await store.decide("00000000-0000-4000-8000-000000000000", "approved", "admin", null)).toBe("not_found");
    expect(await store.find(p!.id, "h1")).toMatchObject({ status: "approved", reviewedBy: "admin", note: "fine" });
    expect(await store.countPending()).toBe(0);

    // One open request per project; a superseded one reopens; admins are emailed at most hourly.
    const a = await store.request({ ...req, hash: "h2" });
    const b = await store.request({ ...req, hash: "h3" });
    expect(await store.get(a.review.id)).toMatchObject({ status: "superseded", preview: { sections: [], css: "" } });
    expect(await store.find(p!.id, "h1")).toMatchObject({ status: "approved" });
    expect(await store.notifiedSince(p!.id, new Date(Date.now() - 60_000))).toBe(false);
    await store.markNotified(b.review.id, new Date());
    expect(await store.notifiedSince(p!.id, new Date(Date.now() - 60_000))).toBe(true);
    const again = await store.request({ ...req, hash: "h2" });
    expect(again).toMatchObject({ created: true, review: { id: a.review.id, status: "pending" } });
    expect(await store.get(b.review.id)).toMatchObject({ status: "superseded" });
    expect(await store.countPending()).toBe(1);
   }, 30_000);
});
