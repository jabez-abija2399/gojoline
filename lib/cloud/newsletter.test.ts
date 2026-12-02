import { beforeEach, describe, expect, it } from "vitest";
import type { Database } from "@/lib/db/client";
import { DbProjectStore } from "@/lib/projects/db-store";
import { MemoryEmailSender } from "@/lib/providers/notify/email";
import { MemoryRateLimiter } from "@/lib/rate-limit";
import { DbSiteStore } from "@/lib/sites/db-store";
import { makeUser, testDb } from "@/test/db";
import { toCsv } from "./csv";
import { DbCloudStore } from "./db-store";
import { formDef } from "./forms";
import { describeLink, isSignupForm, LIMITS, purgePendingSignups, confirmSignup, leaveList, type NewsletterDeps } from "./newsletter";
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
const signUp = (address: string, lang = "am") =>
  handleSubmission(deps, { projectId, formKey: "letter", origin: ORIGIN, siteKey, ip: `10.0.0.${++ip}`, body: { answers: { your_email: address }, lang, _hp: "", _ms: 5000 } });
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
    expect(await describeLink(news, "confirm", token)).toEqual({ site: "selam.gojoline.site" });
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
    // Signing up again starts afresh.
    now = Date.now();
    await signUp("late@example.com");
    expect(await confirmSignup(news, tokenIn("confirm"))).toMatchObject({ ok: true });
  });

  it("unsubscribing takes the address and its answer off the list", async () => {
    await signUp("leave@example.com", "en");
    await confirmSignup(news, tokenIn("confirm"));
    const leave = tokenIn("leave");
    expect(await describeLink(news, "leave", leave)).toEqual({ site: "selam.gojoline.site" });
    expect(await leaveList(news, leave)).toEqual({ ok: true, site: "selam.gojoline.site" });
    expect(await cloud.listSubmissions("alice", projectId)).toEqual([]);
    expect(await leaveList(news, leave)).toEqual({ ok: false });
    // A pending one can be stopped too, before anything reached the owner.
    await signUp("never@example.com", "en");
    expect(await leaveList(news, tokenIn("leave"))).toMatchObject({ ok: true });
    expect(await confirmSignup(news, tokenIn("confirm"))).toEqual({ ok: false });
  });

  it("limits confirmation emails per address and per site", async () => {
    for (let i = 0; i < LIMITS.perAddressDay; i++) expect((await signUp("same@example.com")).status).toBe(201);
    expect(await signUp("same@example.com")).toMatchObject({ status: 429, body: { error: "too_many" } });
    // The refused try counts for the site too.
    for (let i = 0; i < LIMITS.perSiteDay - LIMITS.perAddressDay - 1; i++) expect((await signUp(`p${i}@example.com`)).status).toBe(201);
    expect((await signUp("one-more@example.com")).status).toBe(429);
    expect(email.sent).toHaveLength(LIMITS.perSiteDay - 1);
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
    // Asking again replaces the secrets: the old link no longer works.
    expect(await store.begin({ ...base, confirmHash: "c2", unsubscribeHash: "u2" })).toBe("pending");
    expect(await store.find("confirm", "c1")).toBeNull();
    const row = await store.confirm("c2", new Date(Date.now() - 1000_000));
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
