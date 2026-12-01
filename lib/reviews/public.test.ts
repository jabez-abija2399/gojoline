import { beforeEach, describe, expect, it } from "vitest";
import { senderBucket } from "@/lib/cloud/public-guard";
import type { PublicSite } from "@/lib/cloud/types";
import { MemoryRateLimiter } from "@/lib/rate-limit";
import { MemoryReviewStore } from "./memory-store";
import { LINK, submitReview, type PublicReviewDeps } from "./public";
import type { Review } from "./types";

const ORIGIN = "https://selam.sites.example";
const KEY = "site-key-123";
const PROJECT = "11111111-1111-4111-8111-111111111111";

let site: PublicSite;
let store: MemoryReviewStore;
let limiter: MemoryRateLimiter;
let deps: PublicReviewDeps;
let alerts: Review[];
let now = Date.UTC(2026, 11, 1, 9);

beforeEach(() => {
  now = Date.UTC(2026, 11, 1, 9);
  site = { siteId: "s1", projectId: PROJECT, ownerId: "alice", siteKey: KEY, status: "published", url: ORIGIN, customDomain: null, offline: false };
  store = new MemoryReviewStore(async (id) => (id === PROJECT ? "alice" : null), () => now);
  limiter = new MemoryRateLimiter(() => now);
  alerts = [];
  deps = { store, limiter, site: async (id) => (id === PROJECT ? site : null), notify: (r) => void alerts.push(r), now: () => now };
});

const input = (over: Partial<Parameters<typeof submitReview>[1]> = {}) => ({ projectId: PROJECT, origin: ORIGIN, siteKey: KEY, ip: "10.0.0.1", ...over });
const body = (over: Record<string, unknown> = {}) => ({ name: "Abebe Kebede", initialsOnly: false, rating: 5, text: "The best macchiato on Bole Road.", contact: "0911 22 33 44", lang: "en", _hp: "", _ms: 9000, ...over });
const send = (over: Record<string, unknown> = {}, i: Partial<Parameters<typeof submitReview>[1]> = {}) => submitReview(deps, { ...input(i), body: body(over) });
const stored = () => store.list("alice", PROJECT);

describe("POST /reviews: guards", () => {
  it("stores a pending review, tells the owner, and answers only ok (nothing about the stored review)", async () => {
    const r = await send();
    expect(r.status).toBe(201);
    expect(r.body).toEqual({ ok: true });
    expect(r.allowOrigin).toBe(ORIGIN);
    const [review] = await stored();
    expect(review).toMatchObject({ number: "R-1", status: "pending", name: "Abebe Kebede", rating: 5, text: "The best macchiato on Bole Road.", contact: "0911 22 33 44", lang: "en" });
    expect(alerts.map((a) => a.number)).toEqual(["R-1"]);
  });

  it("needs a published, awake site, its own address and its key", async () => {
    expect((await send({}, { projectId: "22222222-2222-4222-8222-222222222222" })).status).toBe(404);
    expect((await send({}, { origin: "https://evil.example" })).status).toBe(403);
    expect((await send({}, { origin: null })).status).toBe(403);
    expect((await send({}, { siteKey: "wrong" })).status).toBe(403);
    site.offline = true;
    expect((await send()).status).toBe(404);
    site.offline = false;
    site.status = "taken_down";
    expect((await send()).status).toBe(404);
    expect(await stored()).toHaveLength(0);
  });

  it("bots (the hidden field, or sent within 3 seconds) get a quiet 202 and nothing is stored", async () => {
    expect((await send({ _hp: "http://spam" })).status).toBe(202);
    expect((await send({ _ms: 2000 })).status).toBe(202);
    expect((await send({ _ms: "9000" })).status).toBe(202);
    expect(await stored()).toHaveLength(0);
    expect(alerts).toHaveLength(0);
  });

  it("checks every field (Zod): name and words required and capped, rating 1-5, contact a phone or email, nothing extra", async () => {
    deps.limits = { perIpPerMinute: 100 };
    for (const [over, field] of [
      [{ name: "" }, "name"],
      [{ name: "x".repeat(61) }, "name"],
      [{ text: "" }, "text"],
      [{ text: "x".repeat(601) }, "text"],
      [{ rating: 0 }, "rating"],
      [{ rating: 6 }, "rating"],
      [{ rating: 4.5 }, "rating"],
      [{ contact: "call me maybe" }, "contact"],
      [{ lang: "fr" }, "lang"],
      [{ status: "approved" }, ""],
    ] as const) {
      const r = await send(over);
      expect(r.status, JSON.stringify(over)).toBe(422);
      expect(r.body.field).toBe(field);
    }
    expect(await stored()).toHaveLength(0);
  });

  it("no rating and no contact are fine; an email contact is fine; control characters are taken out", async () => {
    expect((await send({ rating: undefined, contact: undefined, text: "Good\u0000 tea‮." }, { ip: "10.0.0.2" })).status).toBe(201);
    expect((await send({ contact: "abebe@example.com" }, { ip: "10.0.0.3" })).status).toBe(201);
    const list = await stored();
    expect(list.find((r) => r.seq === 1)).toMatchObject({ rating: null, contact: null, text: "Good tea." });
    expect(list.find((r) => r.seq === 2)?.contact).toBe("abebe@example.com");
  });

  it("refuses links and the keyword checks' words", async () => {
    deps.limits = { perIpPerMinute: 100 };
    expect((await send({ text: "Great! Visit https://spam.example for prizes" })).body.error).toBe("links");
    expect((await send({ text: "best deals at cheap-pills.com" })).body.error).toBe("links");
    expect((await send({ text: "join t.me/spamchannel" })).body.error).toBe("links");
    expect((await send({ name: "www.example" })).body.error).toBe("links");
    expect((await send({ text: "Double your money with us, guaranteed profit" })).body.error).toBe("content");
    expect(await stored()).toHaveLength(0);
    expect(LINK.test("ጥሩ ቡና፣ ደስ የሚል ቦታ።")).toBe(false);
    expect(LINK.test("Open 7 a.m. to 9 p.m., great service.")).toBe(false);
  });

  it("refuses phone numbers and long digit runs in the name or words (the contact has its own private field)", async () => {
    deps.limits = { perIpPerMinute: 100 };
    for (const text of ["Call me on 0911 22 33 44", "Call +251-911-223344", "Account 1000123456", "ref 123456", "ስልክ ፩ 0911223344"]) expect((await send({ text })).body.error, text).toBe("numbers");
    expect((await send({ name: "Abebe 0911223344" })).body.error).toBe("numbers");
    // Full-width digits count too.
    expect((await send({ text: "call ０９１１２２３３４４" })).body.error).toBe("numbers");
    expect(await stored()).toHaveLength(0);
    // Prices, years, times and dates are fine.
    expect((await send({ text: "Lunch for 2 was 450 birr in 2026, open 7:30 to 21:00 on 12/05." })).status).toBe(201);
  });

  it("refuses words written like page markup (they could never be read as markup, but nothing needs them)", async () => {
    deps.limits = { perIpPerMinute: 100 };
    for (const text of ["nice typeof='Review'", "itemprop = review", "ITEMTYPE=x", "property=og:title", "vocab=x"]) expect((await send({ text })).body.error, text).toBe("content");
    expect((await send({ text: "Lovely property, the typeface of the menu is nice." })).status).toBe(201);
  });
});

describe("POST /reviews: limits", () => {
  it("one pending review per sender per site per day (an IPv6 /48 is one sender); again the next day", async () => {
    expect((await send({}, { ip: "2001:db8:1:1::1" })).status).toBe(201);
    const again = await send({}, { ip: "2001:db8:1:ffff::2" });
    expect(again.status).toBe(429);
    expect(again.body.error).toBe("already_pending");
    expect(senderBucket("2001:db8:1:1::1")).toBe(senderBucket("2001:db8:1:ffff::2"));
    // Another network the same day is fine.
    expect((await send({}, { ip: "2001:db8:2::1" })).status).toBe(201);
    now += 86_400_000;
    expect((await send({}, { ip: "2001:db8:1:1::1" })).status).toBe(201);
  });

  it("once the owner approved it, the same sender can write again the same day (only pending ones count)", async () => {
    await send();
    await store.act("alice", PROJECT, 1, "approve");
    expect((await send()).status).toBe(201);
  });

  it("refused tries (invalid, links, bots) spend none of a sender's or the site's allowance", async () => {
    deps.limits = { perIpPerMinute: 100, perIpPerDay: 1, perSitePerDay: 1 };
    for (let i = 0; i < 5; i++) await send({ text: "x".repeat(700) });
    for (let i = 0; i < 5; i++) await send({ text: "see www.spam.example" });
    expect((await send()).status).toBe(201);
  });

  it("per sender: 3 a minute before any read, then 3 a day and 10 a month after the checks", async () => {
    const a = await Promise.all([1, 2, 3, 4].map((i) => send({ _ms: 9000 + i, text: "" })));
    expect(a.map((r) => r.status)).toEqual([422, 422, 422, 429]);
    now += 61_000;
    // Day allowance: tries while one waits are refused as already pending and spend nothing; once
    // the owner has read it, the sender's 3 a day still apply.
    deps.limits = { perIpPerMinute: 100 };
    expect((await send()).status).toBe(201);
    for (let i = 0; i < 4; i++) expect((await send()).body.error).toBe("already_pending");
    await store.act("alice", PROJECT, 1, "approve");
    expect((await send()).status).toBe(201);
    await store.act("alice", PROJECT, 2, "approve");
    expect((await send()).status).toBe(201);
    await store.act("alice", PROJECT, 3, "approve");
    const fourth = await send();
    expect(fourth.status).toBe(429);
    expect(fourth.body.error).toBe("too_many");
  });

  it("sends the four allowances at once (one round trip on the shared limiter)", async () => {
    // Each allowance sees how many were started before it answers: all four, when they go together.
    let started = 0;
    const seen: number[] = [];
    deps.limiter = {
      hit: async (key, limit, ms) => {
        if (key.startsWith("review:ip:")) return limiter.hit(key, limit, ms);
        started++;
        await new Promise((r) => setTimeout(r, 5));
        seen.push(started);
        return { allowed: true, remaining: 1, resetAt: 0 };
      },
    };
    expect((await send()).status).toBe(201);
    expect(seen).toEqual([4, 4, 4, 4]);
  });

  it("per site: at most 30 a day from everyone together", async () => {
    deps.limits = { perSitePerDay: 2 };
    expect((await send({}, { ip: "10.0.1.1" })).status).toBe(201);
    expect((await send({}, { ip: "10.0.1.2" })).status).toBe(201);
    const third = await send({}, { ip: "10.0.1.3" });
    expect(third.status).toBe(429);
    expect(third.body.error).toBe("too_many");
    expect(await stored()).toHaveLength(2);
  });

  it("a sender who already has one waiting spends none of the site's allowance", async () => {
    deps.limits = { perIpPerMinute: 100, perIpPerDay: 100, perSitePerDay: 2 };
    expect((await send({}, { ip: "10.0.1.1" })).status).toBe(201);
    for (let i = 0; i < 5; i++) expect((await send({}, { ip: "10.0.1.1" })).body.error).toBe("already_pending");
    expect((await send({}, { ip: "10.0.1.2" })).status).toBe(201);
  });

  it("refuses new reviews while more than 50 wait for the owner (told plainly), and takes them again once read", async () => {
    deps.limits = { perIpPerMinute: 1000, perIpPerDay: 1000, perSitePerDay: 1000 };
    for (let i = 0; i < 51; i++) expect((await send({}, { ip: `10.1.${i}.1` })).status).toBe(201);
    const full = await send({}, { ip: "10.2.0.1" });
    expect(full.status).toBe(429);
    expect(full.body.error).toBe("full");
    await store.act("alice", PROJECT, 1, "approve");
    expect((await send({}, { ip: "10.2.0.1" })).status).toBe(201);
  });
});
