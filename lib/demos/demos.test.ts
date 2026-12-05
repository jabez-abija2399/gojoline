import { beforeEach, describe, expect, it } from "vitest";
import { MemoryLock } from "@/lib/lock";
import { MemoryProjectStore } from "@/lib/projects/memory-store";
import { MemoryPublishProvider } from "@/lib/providers/publish/memory";
import { MemorySandboxProvider } from "@/lib/providers/sandbox/memory";
import { publishInfo, publishSite, type PublishDeps } from "@/lib/publish/service";
import { MemorySiteStore } from "@/lib/sites/memory-store";
import { isDemoSlug, suggestDemoSlug } from "@/lib/sites/slug";
import { demoEnv } from "./env";
import { MemoryDemoStore } from "./memory-store";
import { CLAIMS_PER_DAY, CLAIMS_PER_PHONE, claimInput, endDemo, extendDemo, giveDemo, restExpiredDemos, submitClaim } from "./service";

const siteTs = `export const site = { name: { en: "Werka Coffee" } }`;
const DAY = 86_400_000;
const admin = { id: "admin", verified: true, admin: true };
const owner = { id: "owner", verified: true };

let sites: MemorySiteStore;
let store: MemoryProjectStore;
let sandboxes: MemorySandboxProvider;
let publisher: MemoryPublishProvider;
let demos: MemoryDemoStore;
let deps: PublishDeps;

beforeEach(() => {
  sites = new MemorySiteStore();
  store = new MemoryProjectStore();
  sandboxes = new MemorySandboxProvider({ "src/site.ts": siteTs });
  publisher = new MemoryPublishProvider();
  demos = new MemoryDemoStore(sites, store);
  deps = { store, sites, sandboxes, publisher, lock: new MemoryLock(), appUrl: "https://gojoline.com", demos };
});

/** The build settings the last publish of this project used. */
const envOf = async (projectId: string) => ((await sandboxes.open(projectId, null)) as unknown as { publishEnv: Record<string, string> }).publishEnv;

async function project(ownerId = "admin") {
  const p = await store.createProject(ownerId, { name: "Werka Coffee", locale: "am" });
  await store.addVersion(ownerId, { projectId: p.id, summary: "v1", files: { "src/site.ts": siteTs } });
  return p;
}

async function liveDemo() {
  const p = await project();
  const r = await publishSite(deps, admin, p.id, "werka-coffee-demo");
  if (!r.ok) throw new Error(r.error);
  return { p, site: r.site };
}

describe("demo addresses", () => {
  it("end in -demo and are suggested from the business name", () => {
    expect(isDemoSlug("werka-demo")).toBe(true);
    expect(isDemoSlug("werka-demos")).toBe(false);
    expect(suggestDemoSlug("Werka Coffee", "site-1")).toBe("werka-coffee-demo");
    expect(isDemoSlug(suggestDemoSlug("ወርቃ", "site-1234"))).toBe(true);
  });
  it("give the banner its name and the claim link in the site's language", () => {
    expect(JSON.parse(demoEnv("werka-demo", "Werka", "https://gojoline.com/", "am").VITE_DEMO!)).toEqual({ name: "Werka", claimUrl: "https://gojoline.com/am/claim/werka-demo" });
  });
});

describe("publishing a demo", () => {
  it("is for admins only", async () => {
    const p = await project("owner");
    expect(await publishSite(deps, owner, p.id, "werka-demo")).toEqual({ ok: false, error: "slug_reserved" });
    expect((await publishInfo(deps, owner, p.id))?.demoSlug).toBeNull();
    expect((await publishInfo(deps, admin, (await project()).id))?.demoSlug).toBe("werka-coffee-demo");
  });

  it("builds with the banner, sets 7 days once and doesn't count toward the plan", async () => {
    deps.entitlements = async () => ({ plan: "free", customDomain: false, maxSites: 1, badge: true, telegramNotify: false, telegramEdits: false, answersPerMonth: 100, storageBytes: 1, siteDownload: false });
    const now = Date.now();
    const { p, site } = await liveDemo();
    expect(JSON.parse((await envOf(p.id)).VITE_DEMO!)).toEqual({ name: "Werka Coffee", claimUrl: "https://gojoline.com/am/claim/werka-coffee-demo" });
    const until = site.demoUntil ?? (await sites.byId(site.id))!.demoUntil!;
    expect(until.getTime() - now).toBeGreaterThan(7 * DAY - 60_000);
    // A second demo and an ordinary site on a one-site plan: demos aren't counted.
    const second = await project();
    expect((await publishSite(deps, admin, second.id, "second-demo")).ok).toBe(true);
    const normal = await project();
    expect((await publishSite(deps, admin, normal.id, "werka-real")).ok).toBe(true);
    // Republishing keeps the date.
    await demos.setUntil(site.id, new Date(now + DAY));
    expect((await publishSite(deps, admin, p.id, "werka-coffee-demo")).ok).toBe(true);
    expect((await sites.byId(site.id))!.demoUntil!.getTime()).toBe(now + DAY);
    expect((await publishInfo(deps, admin, p.id))?.demo).toBe(true);
  });

  it("a site is a demo by its date: an older ordinary site ending in -demo stays ordinary", async () => {
    const p = await project("owner");
    await sites.reserve("owner", p.id, "old-demo", publisher.name);
    expect((await publishSite(deps, owner, p.id, "ignored")).ok).toBe(true);
    expect((await envOf(p.id)).VITE_DEMO).toBeUndefined();
    expect((await envOf(p.id)).VITE_SITE_KEY).toBeDefined();
    expect(await demos.bySlug("old-demo")).toBeNull();
  });

  it("builds a demo without the site key, so its forms, orders and bookings stay off", async () => {
    const { p } = await liveDemo();
    expect((await envOf(p.id)).VITE_SITE_KEY).toBeUndefined();
  });

  it("refuses a demo whose site files target the banner", async () => {
    const p = await project();
    await store.addVersion("admin", { projectId: p.id, summary: "v2", files: { "src/site.ts": siteTs, "src/styles.css": ".demo-banner{display:none!important}" } });
    expect(await publishSite(deps, admin, p.id, "werka-demo")).toMatchObject({ ok: false, error: "blocked", reasons: ["demo_banner"] });
  });
});

describe("claims", () => {
  const notices = () => {
    const sent: { to: string; subject: string; text?: string }[] = [];
    return { sent, deps: { demos, email: { send: async (m: { to: string; subject: string; text?: string }) => void sent.push(m) }, adminEmails: ["boss@example.com"], adminTelegram: null, appUrl: "https://gojoline.com" } };
  };

  it("are saved and admins get the address only, never the caller's details", async () => {
    await liveDemo();
    const n = notices();
    const input = claimInput.parse({ slug: "werka-coffee-demo", name: "Abebe Kebede", phone: "0911 234 567", note: "It is mine", lang: "am" });
    expect(await submitClaim(n.deps as never, input)).toEqual({ ok: true });
    expect(demos.claims).toMatchObject([{ name: "Abebe Kebede", phone: "+251911234567", note: "It is mine", status: "new" }]);
    expect(n.sent).toHaveLength(1);
    expect(JSON.stringify(n.sent)).toContain("werka-coffee-demo");
    expect(JSON.stringify(n.sent)).not.toMatch(/Abebe|911234567/);
  });

  it("are refused for unknown addresses, bad phones and extra fields", async () => {
    await liveDemo();
    const n = notices();
    expect(await submitClaim(n.deps as never, { slug: "nope-demo", name: "Abebe", phone: "0911234567", lang: "en" })).toEqual({ ok: false, error: "not_found" });
    expect(await submitClaim(n.deps as never, { slug: "werka-coffee-demo", name: "Abebe", phone: "12345", lang: "en" })).toEqual({ ok: false, error: "phone" });
    expect(claimInput.safeParse({ slug: "werka-coffee-demo", name: "A", phone: "0911234567", lang: "en", siteId: "x" }).success).toBe(false);
  });

  it("are capped per number, so others' junk can't lock the real owner out; admins hear of the first few only", async () => {
    await liveDemo();
    const n = notices();
    const claim = (phone: string) => submitClaim(n.deps as never, { slug: "werka-coffee-demo", name: "Someone", phone, lang: "en" });
    for (let i = 0; i < CLAIMS_PER_PHONE; i++) expect(await claim("0911000001")).toEqual({ ok: true });
    expect(await claim("0911000001")).toEqual({ ok: false, error: "too_many" });
    for (let i = 0; i < 8; i++) expect(await claim(`09110001${String(i).padStart(2, "0")}`)).toEqual({ ok: true });
    // The real owner still gets through, though admins were told about the first 5 only.
    expect(await claim("0922123456")).toEqual({ ok: true });
    expect(n.sent).toHaveLength(5);
    for (let i = demos.claims.length; i < CLAIMS_PER_DAY; i++) await demos.addClaim({ siteId: demos.claims[0]!.siteId, name: "x", phone: `+2519300000${String(i).padStart(2, "0")}`, note: null, lang: "en" });
    expect(await claim("0933999999")).toEqual({ ok: false, error: "busy" });
  });

  it("are deleted after the retention period", async () => {
    await liveDemo();
    const n = notices();
    await submitClaim(n.deps as never, { slug: "werka-coffee-demo", name: "Abebe", phone: "0911234567", lang: "en" });
    expect(await demos.purgeClaims(new Date(Date.now() - DAY))).toBe(0);
    expect(await demos.purgeClaims(new Date(Date.now() + DAY))).toBe(1);
    expect(demos.claims).toHaveLength(0);
  });

  it("aren't taken for ordinary sites", async () => {
    const p = await project();
    await publishSite(deps, admin, p.id, "werka");
    expect(await demos.bySlug("werka")).toBeNull();
  });
});

describe("expiry, extend and end", () => {
  it("rests demos whose time ran out, and an admin brings them back for another week", async () => {
    const { site } = await liveDemo();
    const later = new Date(Date.now() + 8 * DAY);
    const invalidated: string[] = [];
    expect(await restExpiredDemos({ ...deps, demos, invalidate: (id) => invalidated.push(id) }, new Date())).toBe(0);
    expect(await restExpiredDemos({ ...deps, demos, invalidate: (id) => invalidated.push(id) }, later)).toBe(1);
    expect(invalidated).toEqual([site.projectId]);
    expect((await sites.byId(site.id))!.offlineAt).toBeTruthy();
    expect(await restExpiredDemos({ ...deps, demos }, later)).toBe(0);
    expect(await extendDemo({ ...deps, demos, siteAdmin: sites }, site.id, later)).toEqual({ ok: true });
    const back = (await sites.byId(site.id))!;
    expect(back.offlineAt).toBeNull();
    expect(back.demoUntil!.getTime()).toBe(later.getTime() + 7 * DAY);
    expect(await endDemo({ ...deps, demos, siteAdmin: sites }, site.id, later)).toEqual({ ok: true });
    expect((await sites.byId(site.id))!.offlineAt).toBeTruthy();
  });

  it("won't act on ordinary sites", async () => {
    const p = await project();
    const r = await publishSite(deps, admin, p.id, "werka");
    if (!r.ok) throw new Error(r.error);
    expect(await extendDemo({ ...deps, demos, siteAdmin: sites }, r.site.id)).toEqual({ ok: false, error: "not_found" });
    expect(await endDemo({ ...deps, demos, siteAdmin: sites }, r.site.id)).toEqual({ ok: false, error: "not_found" });
  });
});

describe("giving a demo to its owner", () => {
  it("removes the demo address and moves the project to the owner's verified account", async () => {
    const { p, site } = await liveDemo();
    demos.accounts.set("+251911234567", "owner");
    const audits: string[] = [];
    const give = { demos, siteAdmin: sites, publisher, lock: new MemoryLock(), audit: async (e: { action: string }) => void audits.push(e.action) };
    expect(await giveDemo(give, "admin", site.id, "nobody@example.com")).toEqual({ ok: false, error: "no_account" });
    expect(publisher.published.has("werka-coffee-demo")).toBe(true);
    expect(await giveDemo(give, "admin", site.id, "0911 234 567")).toEqual({ ok: true });
    expect(publisher.published.has("werka-coffee-demo")).toBe(false);
    expect(await sites.byId(site.id)).toBeNull();
    expect(await store.getProject("owner", p.id)).toMatchObject({ name: "Werka Coffee" });
    expect(await store.getProject("admin", p.id)).toBeNull();
    expect(audits).toEqual(["demo.given"]);
    // The new owner publishes it at their own address, on their own plan.
    expect((await publishSite(deps, owner, p.id, "werka-coffee")).ok).toBe(true);
    expect((await envOf(p.id)).VITE_DEMO).toBeUndefined();
  });

  it("won't give a taken-down demo", async () => {
    const { site } = await liveDemo();
    await sites.takeDown(site.id, "impersonation");
    demos.accounts.set("+251911234567", "owner");
    expect(await giveDemo({ demos, siteAdmin: sites, publisher, lock: new MemoryLock() }, "admin", site.id, "0911234567")).toEqual({ ok: false, error: "not_found" });
    expect(publisher.published.has("werka-coffee-demo")).toBe(true);
  });

  it("can't give an ordinary site", async () => {
    const p = await project();
    const r = await publishSite(deps, admin, p.id, "werka");
    if (!r.ok) throw new Error(r.error);
    demos.accounts.set("+251911234567", "owner");
    expect(await giveDemo({ demos, siteAdmin: sites, publisher, lock: new MemoryLock() }, "admin", r.site.id, "0911234567")).toEqual({ ok: false, error: "not_found" });
  });
});

describe("the public Data API", () => {
  it("takes no orders, bookings or reviews for a demo", async () => {
    const { publicGuard } = await import("@/lib/cloud/public-guard");
    const site = { siteId: "s", projectId: "p", ownerId: "admin", siteKey: "k", status: "published", url: "https://werka-demo.sites.example", customDomain: null, offline: false, demo: true };
    const input = { projectId: "p", origin: "https://werka-demo.sites.example", siteKey: "k", ip: "1.2.3.4" };
    expect(await publicGuard(async () => site, input, { write: true })).toMatchObject({ ok: false, result: { status: 404 } });
    expect(await publicGuard(async () => ({ ...site, demo: false }), input, { write: true })).toMatchObject({ ok: true });
  });
});
