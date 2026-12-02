import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Database } from "@/lib/db/client";
import { DbProjectStore } from "@/lib/projects/db-store";
import { MemoryEmailSender } from "@/lib/providers/notify/email";
import { MemoryRateLimiter } from "@/lib/rate-limit";
import { DbSiteStore } from "@/lib/sites/db-store";
import { makeUser, testDb } from "@/test/db";
import { toCsv } from "./csv";
import { DbCloudStore } from "./db-store";
import { formDef } from "./forms";
import { BIG_PROVIDERS, beginSignup, describeLink, isSignupForm, LIMITS, mailbox, purgePendingSignups, confirmSignup, leaveList, type NewsletterDeps } from "./newsletter";
import { resultQuery, resultSite } from "./newsletter-result";
import { siteOrigins } from "./submit";
import { eq } from "drizzle-orm";
import { formSubmissions, newsletterSignups, sites as sitesTable } from "@/lib/db/schema";
import { DbNewsletterStore, MemoryNewsletterStore, type NewsletterStore } from "./newsletter-store";
import { handleSubmission, type SubmitDeps } from "./submit";
import type { Submission } from "./types";

const ORIGIN = "https://selam.gojoline.site";
const APP = "https://gojoline.afridea.et";
const letter = formDef.parse({
  type: "form",
  id: "letter",
  kind: "registration",
  heading: { en: "News" },
  fields: [{ name: "your_email", label: { en: "Your email" }, type: "email", required: true }],
  submitLabel: { en: "Subscribe" },
  successMessage: { en: "Thanks" },
});

let db: Database;
let cloud: DbCloudStore;
let email: MemoryEmailSender;
let deps: SubmitDeps;
let news: NewsletterDeps;
let projectId: string;
let siteKey: string;
let now: number;
const notified: Submission[] = [];

beforeEach(async () => {
  db = await testDb();
  await makeUser(db, "alice");
  const p = await new DbProjectStore(db).createProject("alice", { name: "Selam", locale: "en" });
  projectId = p.id;
  const sites = new DbSiteStore(db);
  await sites.reserve("alice", p.id, "selam", "vercel");
  const site = await sites.savePublished("alice", { projectId: p.id, slug: "selam", provider: "vercel", providerProjectId: "prj", url: ORIGIN, publishedVersion: 1, lastDeploymentId: "d", publishedAt: new Date() });
  siteKey = site.siteKey!;
  cloud = new DbCloudStore(db);
  await cloud.saveForms(site.id, [letter]);
  email = new MemoryEmailSender();
  now = Date.now();
  notified.length = 0;
  news = { store: new DbNewsletterStore(db), cloud, limiter: new MemoryRateLimiter(), email, appUrl: APP, notify: async (s) => void notified.push(s), now: () => now };
  deps = { cloud, limiter: new MemoryRateLimiter(), newsletter: news };
}, 30_000);

let ip = 0;
const signUp = (address: string, lang = "am", from = `10.${Math.floor(++ip / 250)}.0.${ip % 250}`) =>
  handleSubmission(deps, { projectId, formKey: "letter", origin: ORIGIN, siteKey, ip: from, body: { answers: { your_email: address }, lang, _hp: "", _ms: 5000 } });
/** The secret in the last email's link of that kind. */
const tokenIn = (kind: "confirm" | "leave", i = -1) => new RegExp(`/subscription\\?a=${kind}&t=([A-Za-z0-9_-]{43})`).exec(email.sent.at(i)!.text)![1]!;

describe("email-list sign-ups (double opt-in)", () => {
  it("knows a sign-up form: one email field and nothing else", () => {
    expect(isSignupForm(letter)).toBe(true);
    expect(isSignupForm({ fields: [...letter.fields, { name: "name", label: { en: "Name" }, type: "text" }] })).toBe(false);
    expect(isSignupForm({ fields: [{ name: "x", label: { en: "X" }, type: "text" }] })).toBe(false);
  });

  it("emails a link first; the address reaches the owner's list only after it is used", async () => {
    expect(await signUp(" Abebe@Example.com ")).toEqual({ status: 201, body: { ok: true, confirm: true }, allowOrigin: ORIGIN });
    expect(email.sent).toHaveLength(1);
    expect(email.sent[0]).toMatchObject({ to: "abebe@example.com", subject: expect.stringContaining("selam.gojoline.site") });
    expect(email.sent[0]!.text).toContain(`${APP}/am/subscription?a=confirm&t=`);
    expect(email.sent[0]!.text).toContain(`${APP}/am/subscription?a=leave&t=`);
    // Nothing for the owner yet: not in Messages, not in the export.
    expect(await cloud.listSubmissions("alice", projectId)).toEqual([]);
    expect(notified).toEqual([]);

    const token = tokenIn("confirm");
    expect(await describeLink(news, "confirm", token)).toEqual({ site: "selam.gojoline.site", email: "a•••@example.com" });
    expect(await confirmSignup(news, token)).toEqual({ ok: true, site: "selam.gojoline.site" });
    const list = await cloud.listSubmissions("alice", projectId);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ formKey: "letter", kind: "registration", lang: "am", data: { your_email: "abebe@example.com" } });
    expect(toCsv(list)).toContain("abebe@example.com");
    expect(notified).toHaveLength(1);
    // A link works once.
    expect(await confirmSignup(news, token)).toEqual({ ok: false });
    expect(await describeLink(news, "confirm", token)).toBeNull();
    expect(await cloud.listSubmissions("alice", projectId)).toHaveLength(1);
  });

  it("an address already on the list gets no more mail, and the visitor sees the same answer", async () => {
    await signUp("abebe@example.com");
    await confirmSignup(news, tokenIn("confirm"));
    expect((await signUp("ABEBE@example.com")).status).toBe(201);
    expect(email.sent).toHaveLength(1);
  });

  it("a confirmation link expires after 7 days and the pending sign-up is cleared", async () => {
    await signUp("late@example.com");
    const token = tokenIn("confirm");
    now += 7 * 86_400_000 + 60_000;
    expect(await describeLink(news, "confirm", token)).toBeNull();
    expect(await confirmSignup(news, token)).toEqual({ ok: false });
    expect(await purgePendingSignups(news.store, now)).toBe(1);
    expect(await cloud.listSubmissions("alice", projectId)).toEqual([]);
    // Signing up again starts afresh (the old row is gone).
    now = Date.now();
    await signUp("late@example.com");
    expect(await confirmSignup(news, tokenIn("confirm"))).toMatchObject({ ok: true });
  });

  it("unsubscribing takes the address and its answer off the list", async () => {
    await signUp("leave@example.com", "en");
    await confirmSignup(news, tokenIn("confirm"));
    const leave = tokenIn("leave");
    expect(await describeLink(news, "leave", leave)).toEqual({ site: "selam.gojoline.site", email: "l•••@example.com" });
    expect(await leaveList(news, leave)).toEqual({ ok: true, site: "selam.gojoline.site" });
    expect(await cloud.listSubmissions("alice", projectId)).toEqual([]);
    expect(await leaveList(news, leave)).toEqual({ ok: false });
    // A pending one can be stopped too, before anything reached the owner.
    await signUp("never@example.com", "en");
    expect(await leaveList(news, tokenIn("leave"))).toMatchObject({ ok: true });
    expect(await confirmSignup(news, tokenIn("confirm"))).toEqual({ ok: false });
  });

  it("limits confirmation emails per mailbox (however written) and per site", async () => {
    // One Gmail inbox written three ways: a repeat within 10 minutes sends nothing new, and the
    // fourth try is refused.
    for (const a of ["same.person@gmail.com", "SamePerson+news@googlemail.com", "sameperson@gmail.com"]) expect((await signUp(a)).status).toBe(201);
    expect(await signUp("s.a.m.e.person+x@gmail.com")).toMatchObject({ status: 429, body: { error: "too_many" } });
    // The refused try stopped at the address: the site has counted 3.
    for (let i = 0; i < LIMITS.perSiteDay - 3; i++) expect((await signUp(`p${i}@example.com`)).status).toBe(201);
    expect((await signUp("one-more@example.com")).status).toBe(429);
  });

  it("refuses sign-ups when no email can be sent, and ignores links that can't be ours", async () => {
    news.email = null;
    expect(await signUp("a@example.com")).toMatchObject({ status: 503, body: { error: "unavailable" } });
    delete deps.newsletter;
    expect((await signUp("a@example.com")).status).toBe(503);
    expect(await confirmSignup(news, "short")).toEqual({ ok: false });
    expect(await confirmSignup(news, "x".repeat(43))).toEqual({ ok: false });
    expect(await describeLink(news, "leave", undefined)).toBeNull();
  });
});

describe("newsletter stores agree", () => {
  async function check(store: NewsletterStore, siteId: string, projectId: string) {
    const base = { siteId, projectId, ownerId: "alice", formKey: "letter", email: "a@example.com", lang: "en" };
    expect(await store.begin({ ...base, confirmHash: "c1", unsubscribeHash: "u1" })).toBe("pending");
    // Asking again within 10 minutes changes nothing: the first link keeps working.
    expect(await store.begin({ ...base, confirmHash: "c2", unsubscribeHash: "u2" })).toBe("unchanged");
    expect(await store.find("confirm", "c2")).toBeNull();
    const row = await store.confirm("c1", new Date(Date.now() - 1000_000));
    expect(row).toMatchObject({ email: "a@example.com", status: "confirmed" });
    // Confirmed but without its answer (the owner deleted it): it can start again.
    expect(await store.begin({ ...base, confirmHash: "c3", unsubscribeHash: "u3" })).toBe("pending");
    expect(await store.purgePending(new Date(Date.now() + 1000))).toBe(1);
    expect(await store.find("unsubscribe", "u3")).toBeNull();
  }
  it("in memory", () => check(new MemoryNewsletterStore(), "s", "p"));
  it("in Postgres", async () => {
    const site = await cloud.publicSite(projectId);
    await check(new DbNewsletterStore(db), site!.siteId, projectId);
  });
});

describe("sign-up abuse limits and link safety (security review 2026-12-02)", () => {
  it("normalises a mailbox for the limit: case, +tags, and Gmail's dots", () => {
    expect(mailbox(" A.B+news@GoogleMail.com ")).toEqual({ address: "ab@gmail.com", domain: "gmail.com" });
    expect(mailbox("a.b+x@example.com")).toEqual({ address: "a.b@example.com", domain: "example.com" });
  });

  it("limits one sender network across all sites, one recipient domain, and the day in all (telling admins once)", async () => {
    const site = (await cloud.publicSite(projectId))!;
    const form = letter;
    // Made-up sites, so the sign-ups are kept in memory.
    news = { ...news, store: new MemoryNewsletterStore() };
    // One sender network across many sites (other site ids): 10 a day, IPv6 counted per /48.
    const otherSite = () => ({ ...site, siteId: crypto.randomUUID() });
    for (let i = 0; i < LIMITS.perSenderDay; i++) expect(await beginSignup(news, otherSite(), form, `net${i}@example.com`, "en", "203.0.113.9")).toEqual({ ok: true });
    expect(await beginSignup(news, otherSite(), form, "net-more@example.com", "en", "203.0.113.9")).toEqual({ ok: false, error: "too_many" });
    for (let i = 0; i < LIMITS.perSenderDay; i++) await beginSignup(news, otherSite(), form, `v6-${i}@example.com`, "en", `2001:db8:1:${i}::1`);
    expect(await beginSignup(news, otherSite(), form, "v6-more@example.com", "en", "2001:db8:1:ffff::2")).toEqual({ ok: false, error: "too_many" });

    let floods = 0;
    const limiter = new MemoryRateLimiter();
    const flood = { ...news, limiter, onFlood: async () => void floods++ };
    // The per-domain cap: a fresh limiter, many sites (site ids) and networks, one domain.
    let refused = 0;
    for (let i = 0; i <= LIMITS.perDomainDay; i++) {
      const r = await beginSignup(flood, { ...site, siteId: `00000000-0000-0000-0000-${String(i).padStart(12, "0")}` }, form, `u${i}@one-domain.example`, "en", `198.51.${Math.floor(i / 9)}.${i % 9}`);
      if (!r.ok) refused++;
    }
    expect(refused).toBe(1);
    // The daily total: past it nothing goes out, and admins hear about it once.
    for (let i = 0; i < LIMITS.allDay + 5; i++) await limiter.hit("newsletter:all", LIMITS.allDay, 86_400_000);
    for (let i = 0; i < 3; i++) expect(await beginSignup(flood, { ...site, siteId: crypto.randomUUID() }, form, `late${i}@example.org`, "en", `192.0.2.${i}`)).toEqual({ ok: false, error: "too_many" });
    expect(floods).toBe(1);
  });

  it("sends the email after answering, so a listed and a new address answer alike", async () => {
    const later: (() => Promise<void>)[] = [];
    news.defer = (task) => void later.push(task);
    expect(await signUp("slow@example.com")).toMatchObject({ status: 201 });
    expect(email.sent).toHaveLength(0);
    await Promise.all(later.map((t) => t()));
    expect(email.sent).toHaveLength(1);
  });

  it("a repeat sign-up within 10 minutes keeps the first link working and sends nothing", async () => {
    await signUp("keep@example.com");
    const first = tokenIn("confirm");
    await signUp("keep@example.com", "en", "198.18.0.1");
    expect(email.sent).toHaveLength(1);
    expect(await confirmSignup(news, first)).toMatchObject({ ok: true });
  });

  it("can't be confirmed while the site is resting or taken down", async () => {
    await signUp("rest@example.com");
    const token = tokenIn("confirm");
    const sites = new DbSiteStore(db);
    await sites.setOffline("alice", projectId, true);
    expect(await describeLink(news, "confirm", token)).toBeNull();
    expect(await confirmSignup(news, token)).toEqual({ ok: false });
    await sites.setOffline("alice", projectId, false);
    await db.update(sitesTable).set({ status: "taken_down" }).where(eq(sitesTable.projectId, projectId));
    expect(await confirmSignup(news, token)).toEqual({ ok: false });
    await db.update(sitesTable).set({ status: "published" }).where(eq(sitesTable.projectId, projectId));
    expect(await confirmSignup(news, token)).toMatchObject({ ok: true });
  });

  it("forgets the address when the owner deletes its answer", async () => {
    await signUp("gone@example.com");
    await confirmSignup(news, tokenIn("confirm"));
    const [answer] = await cloud.listSubmissions("alice", projectId);
    expect(await cloud.deleteSubmission("alice", projectId, answer!.id)).toBe(true);
    expect(await db.select().from(newsletterSignups)).toEqual([]);
    // And the cron clears any confirmed sign-up left without its answer.
    await signUp("orphan@example.com", "en");
    await confirmSignup(news, tokenIn("confirm"));
    await db.update(newsletterSignups).set({ submissionId: null });
    expect(await purgePendingSignups(news.store)).toBe(1);
    expect(await db.select().from(formSubmissions).where(eq(formSubmissions.projectId, projectId))).toHaveLength(1);
  });

  it("shows an unverified own domain nowhere: not as the sender, not as an allowed origin", async () => {
    await db.update(sitesTable).set({ customDomain: "selam.example", customDomainClaimedAt: new Date() }).where(eq(sitesTable.projectId, projectId));
    const unverified = (await cloud.publicSite(projectId))!;
    expect(unverified.customDomain).toBeNull();
    // Abuse reports don't find a site by a domain it never proved either.
    const siteStore = new DbSiteStore(db);
    expect(await siteStore.byAddress(["selam.example"])).toBeNull();
    expect(siteOrigins(unverified)).toEqual([ORIGIN]);
    await signUp("who@example.com", "en");
    expect(email.sent.at(-1)!.subject).toContain("selam.gojoline.site");
    expect(email.sent.at(-1)!.text).not.toContain("selam.example");
    await db.update(sitesTable).set({ customDomainVerifiedAt: new Date() }).where(eq(sitesTable.projectId, projectId));
    const verified = (await cloud.publicSite(projectId))!;
    expect((await siteStore.byAddress(["selam.example"]))?.projectId).toBe(projectId);
    expect(siteOrigins(verified)).toEqual([ORIGIN, "https://selam.example"]);
    expect(await confirmSignup(news, tokenIn("confirm"))).toEqual({ ok: true, site: "selam.example" });
  });

  it("the result page shows a site name only when we signed it, recently", () => {
    const q = new URLSearchParams(resultQuery("secret", "confirmed", "selam.gojoline.site", 1_000));
    const read = (over: Record<string, string> = {}, at = 2_000) => resultSite("secret", { done: q.get("done")!, s: q.get("s")!, e: q.get("e")!, k: q.get("k")!, ...over }, at);
    expect(read()).toBe("selam.gojoline.site");
    expect(read({ s: "evil.example" })).toBeNull();
    expect(read({ done: "left" })).toBeNull();
    expect(read({}, 1_000 + 11 * 60_000)).toBeNull();
    expect(resultSite("other", { done: "confirmed", s: q.get("s")!, e: q.get("e")!, k: q.get("k")! }, 2_000)).toBeNull();
    expect(resultQuery("secret", "dead", "")).toBe("done=dead");
  });
});

describe("the confirmation email (design review 2026-12-02)", () => {
  it("says who is asking and why, in the visitor's language first, with one button and a way to remove the address", async () => {
    news.siteName = async (_site, lang) => (lang === "am" ? "ሰላም ቡቲክ" : "Selam Boutique");
    await signUp("reader@example.com", "am");
    const mail = email.sent.at(-1)!;
    expect(mail.subject).toBe("ምዝገባዎን ያረጋግጡ (ሰላም ቡቲክ) · Confirm your subscription");
    expect(mail.text.indexOf("ሰላም ቡቲክ")).toBeLessThan(mail.text.indexOf("You (or someone"));
    expect(mail.text).toContain("ሰላም ቡቲክ (selam.gojoline.site)");
    expect(mail.text).toMatch(/Confirm my subscription: https:\/\/gojoline\.afridea\.et\/am\/subscription\?a=confirm&t=/);
    expect(mail.text).toContain("Didn't ask for this? Remove this address: ");
    expect(mail.html).toMatch(/<a lang="am" href="https:\/\/gojoline\.afridea\.et\/am\/subscription\?a=confirm&#38;t=[\w-]{43}" style="display:inline-block;min-height:44px/);
    // An English visitor reads English first.
    await signUp("reader2@example.com", "en");
    expect(email.sent.at(-1)!.subject).toBe("Confirm your subscription to Selam Boutique · ምዝገባዎን ያረጋግጡ");
    expect(email.sent.at(-1)!.text.startsWith("You (or someone using this address) signed up for news from Selam Boutique (selam.gojoline.site)")).toBe(true);
  });

  it("shows the visitor a masked address on the link's page", async () => {
    await signUp("reader@example.com", "en");
    expect(await describeLink(news, "confirm", tokenIn("confirm"))).toEqual({ site: "selam.gojoline.site", email: "r•••@example.com" });
  });
});

describe("pre-merge check (2026-12-02)", () => {
  it("one sender can't use up a provider's or a site's share: refused requests count nowhere else", async () => {
    news = { ...news, store: new MemoryNewsletterStore() };
    const site = (await cloud.publicSite(projectId))!;
    const other = () => ({ ...site, siteId: crypto.randomUUID() });
    // The proof of concept: 300 Gmail sign-ups from one address, to many sites.
    let sent = 0;
    for (let i = 0; i < 300; i++) if ((await beginSignup(news, other(), letter, `victim${i}@gmail.com`, "en", "203.0.113.50")).ok) sent++;
    expect(sent).toBe(LIMITS.perSenderDay);
    // Honest Gmail sign-ups, from anywhere, still go out; so do this site's.
    for (let i = 0; i < 20; i++) expect(await beginSignup(news, site, letter, `honest${i}@gmail.com`, "en", `198.18.1.${i}`)).toEqual({ ok: true });
    // Big providers have no per-domain cap at all; a small domain still has one.
    expect(BIG_PROVIDERS.has("gmail.com")).toBe(true);
    expect(LIMITS.perDomainDay).toBeGreaterThanOrEqual(LIMITS.allDay / 2);
  });

  it("a new and an already-listed address do the same work before the answer", async () => {
    const before: string[] = [];
    let answered = false;
    news.siteName = async () => (before.push(answered ? "after:name" : "before:name"), "Selam");
    const sender = news.email!;
    news.email = { send: async (m) => (before.push(answered ? "after:send" : "before:send"), sender.send(m)) };
    const later: (() => Promise<void>)[] = [];
    news.defer = (task) => void later.push(task);
    await signUp("listed@example.com", "en");
    answered = true;
    await Promise.all(later.splice(0).map((t) => t()));
    await confirmSignup({ ...news, defer: undefined }, tokenIn("confirm"));
    answered = false;
    before.length = 0;
    // New address: nothing but the store before the answer; the email waits.
    await signUp("new@example.com", "en");
    expect(before).toEqual([]);
    expect(later).toHaveLength(1);
    // Listed address: the same, and nothing waits.
    await signUp("listed@example.com", "en", "198.18.9.9");
    expect(before).toEqual([]);
    expect(later).toHaveLength(1);
    answered = true;
    await later[0]!();
    expect(before).toEqual(["after:name", "after:send"]);
  });

  it("a failing owner alert is reported, not dropped", async () => {
    const errors: unknown[] = [];
    const spy = vi.spyOn(console, "error").mockImplementation((...a: unknown[]) => void errors.push(a));
    news.notify = async () => {
      throw new Error("telegram down");
    };
    await signUp("alert@example.com", "en");
    expect(await confirmSignup(news, tokenIn("confirm"))).toMatchObject({ ok: true });
    expect(errors.flat().join(" ")).toContain("newsletter owner alert failed");
    spy.mockRestore();
  });
});

