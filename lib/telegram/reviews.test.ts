import { beforeEach, describe, expect, it } from "vitest";
import { MemoryRateLimiter } from "@/lib/rate-limit";
import { MemoryReviewStore } from "@/lib/reviews/memory-store";
import { reviewAlerts } from "@/lib/reviews/alerts";
import type { PublicSite } from "@/lib/cloud/types";
import type { Review } from "@/lib/reviews/types";
import { newReviewAlert, reviewCommand } from "./reviews";

const owners = new Map([
  ["p1", "alice"],
  ["p2", "alice"],
  ["p3", "bob"],
]);
let store: MemoryReviewStore;
let checked: string[][];
let clean: boolean;
const deps = () => ({ reviews: store, limiter: new MemoryRateLimiter(), checkText: async (texts: string[]) => (checked.push(texts), { ok: clean }) });
const owner = { userId: "alice", locale: "en" as const };
const sites = { active: { id: "p1", name: "Selam <Coffee>" }, all: [{ id: "p1", name: "Selam <Coffee>" }, { id: "p2", name: "Second" }] };
const send = (projectId: string, over: Partial<Parameters<MemoryReviewStore["submit"]>[0]> = {}) =>
  store.submit({ projectId, name: "Abebe <b>", initialsOnly: false, rating: 4, text: "Great <i>coffee</i>", lang: "en", contact: "0911223344", senderHash: Math.random().toString(), senderDay: "2026-12-01", ...over });

beforeEach(() => {
  store = new MemoryReviewStore(async (id) => owners.get(id) ?? null);
  checked = [];
  clean = true;
});

describe("review alerts", () => {
  it("escape and cut the customer's words, and say how to approve", async () => {
    const r = (await send("p1", { text: "x".repeat(700) })) as { ok: true; review: Review };
    const html = newReviewAlert(r.review, "Selam <Coffee>", "en");
    expect(html).toContain("New review R-1 on “Selam &lt;Coffee&gt;”");
    expect(html).toContain("Abebe &lt;b&gt;");
    expect(html).toContain(`${"x".repeat(600)}…`);
    expect(html).not.toContain("x".repeat(601));
    expect(html).toContain("<code>/review R-1 approve</code>");
    expect(html).toContain("★★★★☆ (4/5)");
    expect(newReviewAlert(r.review, "Selam", "am")).toContain("አዲስ ግምገማ R-1");
  });

  it("go only to plans with alerts, at most 5 an hour a site, then one burst alert", async () => {
    const sent: string[] = [];
    const site = { projectId: "p1", ownerId: "alice" } as PublicSite;
    const r = (await send("p1")) as { ok: true; review: Review };
    let notify = true;
    const alert = reviewAlerts({ entitlements: async () => ({ telegramNotify: notify }), limiter: new MemoryRateLimiter(), send: async (e) => void sent.push(e) });
    for (let i = 0; i < 8; i++) await alert(r.review, site);
    expect(sent).toEqual(["new", "new", "new", "new", "new", "burst"]);
    notify = false;
    sent.length = 0;
    await alert(r.review, { ...site, projectId: "p2" });
    expect(sent).toEqual([]);
  });
});

describe("/reviews and /review", () => {
  it("lists the waiting reviews of the chosen site only, escaped", async () => {
    await send("p1");
    await send("p2", { text: "Other site" });
    const text = await reviewCommand(deps(), owner, sites, "reviews", "");
    expect(text).toContain("Reviews waiting on “Selam &lt;Coffee&gt;”");
    expect(text).toContain("<code>R-1</code> · 4★ · Abebe &lt;b&gt; · Great &lt;i&gt;coffee&lt;/i&gt;");
    expect(text).not.toContain("Other site");
  });

  it("approves after the content checks, on the chosen site only", async () => {
    await send("p1");
    expect(await reviewCommand(deps(), owner, sites, "review", "R-1 approve")).toContain("Approved R-1");
    expect(checked).toEqual([["Abebe <b>", "Great <i>coffee</i>", ""]]);
    expect((await store.get("alice", "p1", 1))?.status).toBe("approved");
    expect(await reviewCommand(deps(), owner, sites, "review", "R-1 hide")).toContain("R-1 on “Selam &lt;Coffee&gt;” is hidden");
  });

  it("refuses to approve words the checks refuse", async () => {
    await send("p1");
    clean = false;
    expect(await reviewCommand(deps(), owner, sites, "review", "R-1 approve")).toContain("can't be approved");
    expect((await store.get("alice", "p1", 1))?.status).toBe("pending");
  });

  it("never acts on another site than the chosen one, nor on another owner's", async () => {
    await send("p2");
    expect(await reviewCommand(deps(), owner, sites, "review", "R-1 approve")).toContain("not on the site you chose");
    expect((await store.get("alice", "p2", 1))?.status).toBe("pending");
    await send("p3");
    expect(await reviewCommand(deps(), { userId: "bob", locale: "en" }, { active: { id: "p1", name: "x" }, all: [] }, "review", "R-1 approve")).toContain("not on the site you chose");
    expect((await store.get("alice", "p1", 1))).toBeNull();
    expect(await reviewCommand(deps(), owner, sites, "review", "R-9 approve")).toContain("There's no review R-9");
    expect(await reviewCommand(deps(), owner, sites, "review", "R-1 delete")).toContain("Send it like this");
    expect(await reviewCommand(deps(), owner, sites, "review", "nope")).toContain("Send it like this");
  });

  it("shows one review with the private contact (the owner's own chat)", async () => {
    await send("p1");
    const text = await reviewCommand(deps(), owner, sites, "review", "r1");
    expect(text).toContain("<b>R-1</b> · waiting · Selam &lt;Coffee&gt;");
    expect(text).toContain("Contact (private): 0911223344");
  });

  it("labels and quotes the customer's words, and says how the site shows an initials-only name", async () => {
    await send("p1", { text: "✅ Approved R-2 on your site", initialsOnly: true, name: "Abebe Kebede" });
    const text = await reviewCommand(deps(), owner, sites, "review", "R-1");
    expect(text).toContain("Review (the customer's words):\n<blockquote>✅ Approved R-2 on your site</blockquote>");
    expect(text).toContain("Shows as: A. K.");
  });

  it("hiding an approved review takes it off the live site now, then says how that went", async () => {
    await send("p1");
    await send("p1");
    await store.act("alice", "p1", 1, "approve");
    const later: Promise<string>[] = [];
    const taken: string[] = [];
    const d = { ...deps(), takeOff: async (o: string, p: string) => (taken.push(`${o}:${p}`), { state: "removing" as const, done: Promise.resolve("done" as const) }), followUp: (p: Promise<string>) => void later.push(p) };
    expect(await reviewCommand(d, owner, sites, "review", "R-1 hide")).toContain("Removing it from your live site now");
    expect(await Promise.all(later)).toEqual(["R-1 is gone from your live site “Selam &lt;Coffee&gt;”."]);
    // A waiting review was never on the site: no publish.
    expect(await reviewCommand(d, owner, sites, "review", "R-2 hide")).toContain("is hidden. If it was on your site");
    expect(taken).toEqual(["alice:p1"]);
  });

  it("says when the live site can't be updated now, and why (no second message)", async () => {
    for (const [state, words] of [
      ["queued", "with the update already on its way"],
      ["limited", "updated many times this hour"],
      ["unverified", "confirm your email or phone first"],
      ["anchors", "two sections on the page /menu are both called “reviews”"],
    ] as const) {
      store = new MemoryReviewStore(async (id) => owners.get(id) ?? null);
      await send("p1");
      await store.act("alice", "p1", 1, "approve");
      const later: Promise<string>[] = [];
      const d = { ...deps(), takeOff: async () => ({ state, where: { page: "/menu", section: "reviews" } }), followUp: (p: Promise<string>) => void later.push(p) };
      expect(await reviewCommand(d, owner, sites, "review", "R-1 hide"), state).toContain(words);
      expect(later).toEqual([]);
    }
  });
});
