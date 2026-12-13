import { beforeEach, describe, expect, it } from "vitest";
import type { Database } from "@/lib/db/client";
import { makeUser, testDb } from "@/test/db";
import { eq } from "drizzle-orm";
import { abuseReports, sites as sitesTable } from "@/lib/db/schema";
import { DbProjectStore } from "@/lib/projects/db-store";
import { DbSiteStore } from "@/lib/sites/db-store";
import { MemoryProjectStore } from "@/lib/projects/memory-store";
import { MemorySiteStore } from "@/lib/sites/memory-store";
import sharp from "sharp";
import { DbShowcaseStore, makeThumb, MemoryShowcaseStore, placeOf, publishedCardSource, type ShowcaseStore } from "./showcase";
import type { ProjectStore } from "@/lib/projects/types";
import type { SiteAdminStore, SiteStore } from "@/lib/sites/types";

describe("published card", () => {
  const site = (src: string, name: unknown = { en: "Selam Coffee", am: "ሰላም ቡና" }) => JSON.stringify({ name, pages: [{ path: "/", sections: [{ type: "about" }, { type: "hero", image: { src } }] }] });
  it("takes the published name in the site's language and the home hero photo, if it's a site photo", () => {
    expect(publishedCardSource(site("/images/front-door.webp"), "am")).toEqual({ name: "ሰላም ቡና", address: "", hero: "/images/front-door.webp" });
    expect(publishedCardSource(site("/stock/cafe-hero.webp"), "en")).toEqual({ name: "Selam Coffee", address: "", hero: "/stock/cafe-hero.webp" });
    expect(publishedCardSource(site("https://evil.example/x.webp"), "en")?.hero).toBeNull();
    expect(publishedCardSource(site("/images/../secret.webp"), "en")?.hero).toBeNull();
    expect(publishedCardSource(site("/stock/x.webp", ""), "en")).toBeNull();
    expect(publishedCardSource("not json", "en")).toBeNull();
  });
  it("takes the published address in the site's language", () => {
    const withAddress = JSON.stringify({ name: "Selam", business: { address: { en: "Bole Road, Addis Ababa", am: "ቦሌ መንገድ፣ አዲስ አበባ" } }, pages: [] });
    expect(publishedCardSource(withAddress, "en")?.address).toBe("Bole Road, Addis Ababa");
    expect(publishedCardSource(withAddress, "am")?.address).toBe("ቦሌ መንገድ፣ አዲስ አበባ");
  });
  it("names only a known town, and a known Addis Ababa area: never a street, landmark, compound or anything else", () => {
    expect(placeOf("Hawassa")).toBe("Hawassa");
    expect(placeOf("  Piassa ,\n Addis   Ababa ")).toBe("Piassa, Addis Ababa");
    expect(placeOf("Bole Road, near Edna Mall, Bole, Addis Ababa, Ethiopia")).toBe("Bole, Addis Ababa");
    expect(placeOf("ቦሌ መንገድ፣ ቦሌ፣ አዲስ አበባ")).toBe("ቦሌ፣ አዲስ አበባ");
    expect(placeOf("Megenagna, Addis Ababa")).toBe("Megenagna, Addis Ababa");
    expect(placeOf("ቦሌ፤ አዲስ አበባ፣ ኢትዮጵያ")).toBe("ቦሌ፣ አዲስ አበባ");
    // A landmark, street, building, house number or landmark-area before the town is left out.
    expect(placeOf("Bole Road, near Edna Mall, Addis Ababa")).toBe("Addis Ababa");
    expect(placeOf("ቦሌ መንገድ፣ ኤድና ሞል አጠገብ፣ አዲስ አበባ")).toBe("አዲስ አበባ");
    expect(placeOf("Kazanchis, Abc Building 3rd floor, Addis Ababa")).toBe("Addis Ababa");
    expect(placeOf("መርካቶ፣ አንዋር መስጊድ አካባቢ፣ አዲስ አበባ")).toBe("አዲስ አበባ");
    expect(placeOf("Saint George Church, Addis Ababa")).toBe("Addis Ababa");
    expect(placeOf("Abebe's compound, Addis Ababa")).toBe("Addis Ababa");
    expect(placeOf("House No. 12, Hawassa")).toBe("Hawassa");
    // An area name is kept only for Addis Ababa, whose areas we know.
    expect(placeOf("Piazza, Gondar")).toBe("Gondar");
    // A last part that isn't a known town gives nothing at all.
    expect(placeOf("Bole, Africa Avenue")).toBeNull();
    expect(placeOf("Addis Ababa, 1000")).toBeNull();
    expect(placeOf("Bole, me@example.com")).toBeNull();
    expect(placeOf("Abebe Kebede")).toBeNull();
    expect(placeOf("")).toBeNull();
    expect(placeOf(undefined)).toBeNull();
  });
  it("makes a ~640 px WebP thumbnail from the built photo, keyed by its hash", async () => {
    const photo = await sharp({ create: { width: 1600, height: 1000, channels: 3, background: "#884422" } }).webp().toBuffer();
    const t = await makeThumb([{ path: "images/front.webp", data: photo }], "/images/front.webp");
    expect(t).toMatchObject({ width: 640, height: 400, key: expect.stringMatching(/^[0-9a-f]{32}$/) });
    expect((await sharp(t!.data).metadata()).format).toBe("webp");
    expect(await makeThumb([], "/images/front.webp")).toBeNull();
    expect(await makeThumb([{ path: "images/front.webp", data: photo }], null)).toBeNull();
  });
});

async function scenario(store: ShowcaseStore, sites: SiteStore & SiteAdminStore, projects: ProjectStore) {
  const live = await projects.createProject("alice", { name: "Selam Coffee", locale: "en", templateId: "cafe" });
  const draft = await projects.createProject("alice", { name: "Draft", locale: "en" });
  const other = await projects.createProject("bob", { name: "Bob Shop", locale: "en", templateId: "shop" });
  for (const [owner, p, slug] of [["alice", live, "selam"], ["alice", draft, "draft"], ["bob", other, "bob-shop"]] as const) {
    await sites.reserve(owner, p.id, slug, "memory");
  }
  const publish = (owner: string, projectId: string, slug: string) =>
    sites.savePublished(owner, { projectId, slug, provider: "memory", providerProjectId: `prj_${slug}`, url: `https://${slug}.sites.example`, publishedVersion: 1, lastDeploymentId: "d", publishedAt: new Date() });
  const site = await publish("alice", live.id, "selam");
  await publish("bob", other.id, "bob-shop");

  // Off by default; an owner can only switch their own site.
  expect(await store.optedIn("alice", live.id)).toEqual({ on: false, home: false });
  expect(await store.list(10)).toEqual([]);
  expect(await store.setOptIn("bob", live.id, true, true)).toBe(false);
  // Agreed to the current wording (it names the home page and the area).
  expect(await store.setOptIn("alice", live.id, true, true)).toBe(true);
  expect(await store.optedIn("alice", live.id)).toEqual({ on: true, home: true });
  expect(await store.setOptIn("alice", draft.id, true)).toBe(true);
  // Not listed until a publish saved its card (the name and photo that passed the checks).
  expect(await store.list(10)).toEqual([]);
  const data = Buffer.from("thumb");
  await store.savePublished("alice", live.id, { name: "Selam Coffee (published)", place: "Bole, Addis Ababa", ownPhoto: true, locale: "en", thumb: { data, width: 640, height: 400, key: "a".repeat(32) } });
  await store.savePublished("alice", draft.id, { name: "Draft", place: null, ownPhoto: false, locale: "en", thumb: null });
  const list = await store.list(10);
  // The draft isn't live: not listed. The name is the published one, never the project's.
  expect(list).toEqual([expect.objectContaining({ siteId: site.id, ownerId: "alice", name: "Selam Coffee (published)", place: "Bole, Addis Ababa", onHome: true, ownPhoto: true, locale: "en", url: "https://selam.sites.example", templateId: "cafe", thumb: { key: "a".repeat(32), width: 640, height: 400 } })]);
  expect(typeof list[0]!.publishedAt).toBe("string");
  // Saving again keeps the first agreement: it never moves the site up the home page.
  const since = list[0]!.homeSince;
  expect(since).toBeTruthy();
  await new Promise((r) => setTimeout(r, 5));
  await store.setOptIn("alice", live.id, true, true);
  expect((await store.list(10))[0]!.homeSince).toBe(since);
  expect(Buffer.from((await store.thumb("a".repeat(32)))!)).toEqual(data);
  expect(await store.thumb("b".repeat(32))).toBeNull();

  // An admin hides it; it stays in the admin list.
  expect(await store.setHidden(site.id, true)).toBe(true);
  expect(await store.list(10)).toEqual([]);
  expect(await store.thumb("a".repeat(32))).toBeNull();
  expect((await store.adminList(10)).map((e) => [e.name, e.hidden])).toEqual([["Selam Coffee (published)", true]]);
  await store.setHidden(site.id, false);

  // Resting or taken down: not listed.
  await sites.setOffline("alice", live.id, true);
  expect(await store.list(10)).toEqual([]);
  await sites.setOffline("alice", live.id, false);
  expect(await store.list(10)).toHaveLength(1);
  await sites.takeDown(site.id, "scam");
  expect(await store.list(10)).toEqual([]);

  // An opt-in sent from a page showing the older text keeps the showcase but not the home page.
  const old = await projects.createProject("bob", { name: "Old", locale: "en" });
  await sites.reserve("bob", old.id, "old-yes", "memory");
  await publish("bob", old.id, "old-yes");
  await store.savePublished("bob", old.id, { name: "Old", place: "Hawassa", ownPhoto: true, locale: "en", thumb: null });
  await store.setOptIn("bob", old.id, true);
  expect(await store.optedIn("bob", old.id)).toEqual({ on: true, home: false });
  expect((await store.list(10)).find((e) => e.name === "Old")).toMatchObject({ place: null, onHome: false });
  // A demo (an admin's free trial site) is never in the showcase.
  const demo = await projects.createProject("bob", { name: "Demo", locale: "en" });
  await sites.reserve("bob", demo.id, "demo-x", "memory", new Date(Date.now() + 86_400_000));
  await publish("bob", demo.id, "demo-x");
  await store.savePublished("bob", demo.id, { name: "Demo", place: null, ownPhoto: true, locale: "en", thumb: null });
  await store.setOptIn("bob", demo.id, true, true);
  expect((await store.list(10)).map((e) => e.name)).toEqual(["Old"]);
}

describe("DbShowcaseStore (PGlite)", () => {
  let db: Database;
  beforeEach(async () => {
    db = await testDb();
    await makeUser(db, "alice");
    await makeUser(db, "bob");
    // The first test pays for a cold database.
  }, 30_000);
  it("lists only opted-in, live, unhidden sites", async () => {
    await scenario(new DbShowcaseStore(db), new DbSiteStore(db), new DbProjectStore(db));
  }, 30_000);

  it("posts only sites opted in under the wording that includes posts; an older showcase-only yes is not enough", async () => {
    const store = new DbShowcaseStore(db);
    const sites = new DbSiteStore(db);
    const projects = new DbProjectStore(db);
    const p = await projects.createProject("alice", { name: "Selam", locale: "en" });
    await sites.reserve("alice", p.id, "selam", "memory");
    await sites.savePublished("alice", { projectId: p.id, slug: "selam", provider: "memory", providerProjectId: "prj", url: "https://selam.sites.example", publishedVersion: 1, lastDeploymentId: "d", publishedAt: new Date() });
    await store.savePublished("alice", p.id, { name: "Selam", place: "Bole, Addis Ababa", ownPhoto: false, locale: "en", thumb: null });
    // An opt-in from before the posts wording: showcase yes, posts no.
    await db.update(sitesTable).set({ showcase: true, postsConsentAt: null }).where(eq(sitesTable.projectId, p.id));
    expect(await store.list(10)).toHaveLength(1);
    expect(await store.postable(10)).toEqual([]);
    // Nor did it agree to show the area or the home page: listed on the showcase page only, without the area.
    expect((await store.list(10))[0]).toMatchObject({ place: null, onHome: false });
    // Opting in to the current wording agrees to all three; opting out ends them.
    await store.setOptIn("alice", p.id, true, true);
    expect(await store.postable(10)).toHaveLength(1);
    expect((await store.list(10))[0]).toMatchObject({ place: "Bole, Addis Ababa", onHome: true });
    await store.setOptIn("alice", p.id, false);
    expect(await store.postable(10)).toEqual([]);
    expect(await store.list(10)).toEqual([]);
    // Back on later from an older page: the home page needs agreeing to again.
    await store.setOptIn("alice", p.id, true);
    expect((await store.list(10))[0]).toMatchObject({ onHome: false });
  });

  it("leaves out a site with a report waiting for review", async () => {
    const store = new DbShowcaseStore(db);
    const sites = new DbSiteStore(db);
    const projects = new DbProjectStore(db);
    const p = await projects.createProject("alice", { name: "Selam", locale: "en" });
    await sites.reserve("alice", p.id, "selam", "memory");
    const site = await sites.savePublished("alice", { projectId: p.id, slug: "selam", provider: "memory", providerProjectId: "prj", url: "https://selam.sites.example", publishedVersion: 1, lastDeploymentId: "d", publishedAt: new Date() });
    await store.savePublished("alice", p.id, { name: "Selam", place: null, ownPhoto: true, locale: "en", thumb: null });
    await store.setOptIn("alice", p.id, true, true);
    expect(await store.list(10)).toHaveLength(1);
    await db.insert(abuseReports).values({ siteId: site.id, reason: "scam", reporterKey: "k", status: "open" });
    expect(await store.list(10)).toEqual([]);
    // Dismissed by an admin: shown again.
    await db.update(abuseReports).set({ status: "dismissed" }).where(eq(abuseReports.siteId, site.id));
    expect(await store.list(10)).toHaveLength(1);
  });

  it("offers each live site without posts consent for one invitation, never twice", async () => {
    const store = new DbShowcaseStore(db);
    const sites = new DbSiteStore(db);
    const projects = new DbProjectStore(db);
    const live = async (owner: string, name: string, slug: string) => {
      const p = await projects.createProject(owner, { name, locale: "en" });
      await sites.reserve(owner, p.id, slug, "memory");
      await sites.savePublished(owner, { projectId: p.id, slug, provider: "memory", providerProjectId: "prj", url: `https://${slug}.sites.example`, publishedVersion: 1, lastDeploymentId: "d", publishedAt: new Date() });
      return p.id;
    };
    const a = await live("alice", "Selam Cafe", "selam");
    const b = await live("bob", "Abebe Shop", "abebe");
    const c = await live("bob", "Resting", "resting");
    await db.update(sitesTable).set({ offlineAt: new Date() }).where(eq(sitesTable.projectId, c));
    await store.setOptIn("bob", b, true); // already said yes
    const list = await store.invitable(10);
    // No published card yet: no name (never the draft project's), the address is used instead.
    expect(list.map((x) => x.url)).toEqual(["https://selam.sites.example"]);
    expect(list[0]).toMatchObject({ projectId: a, ownerId: "alice", name: "" });
    // A claim is taken once: a parallel run gets nothing; a release offers the site again.
    expect(await store.claimInvite([list[0].siteId])).toEqual([list[0].siteId]);
    expect(await store.claimInvite([list[0].siteId])).toEqual([]);
    expect(await store.invitable(10)).toEqual([]);
    await store.releaseInvite([list[0].siteId]);
    expect(await store.invitable(10)).toHaveLength(1);
    // Not while a report about the site waits for review.
    await db.insert(abuseReports).values({ siteId: list[0].siteId, reason: "scam", reporterKey: "k", status: "open" });
    expect(await store.invitable(10)).toEqual([]);
  });
});

describe("MemoryShowcaseStore", () => {
  it("follows the same rules", async () => {
    const sites = new MemorySiteStore();
    const projects = new MemoryProjectStore();
    await scenario(new MemoryShowcaseStore(sites, projects), sites, projects);
  });
});
