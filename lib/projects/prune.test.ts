import { beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import type { Database } from "@/lib/db/client";
import { customSectionReviews, projects, projectVersions } from "@/lib/db/schema";
import { DbSiteStore } from "@/lib/sites/db-store";
import { makeUser, testDb } from "@/test/db";
import { versionCustomHash } from "./custom-hash";
import { DbProjectStore } from "./db-store";
import { KEEP_LAST, pruneVersions } from "./prune";

let db: Database;
let store: DbProjectStore;

const custom = (code: string) => ({
  "src/site.json": JSON.stringify({ pages: [{ sections: [{ type: "custom", id: "spin", name: "Spin", content: { a: 1 } }] }] }),
  "src/custom/spin.tsx": code,
});

beforeEach(async () => {
  db = await testDb();
  await makeUser(db, "alice");
  await makeUser(db, "bob");
  store = new DbProjectStore(db);
}, 30_000);

async function project(owner: string, summaries: string[], files: (i: number) => Record<string, string> = () => ({ "src/site.json": "{}" })) {
  const p = await store.createProject(owner, { name: "S", locale: "en" });
  for (const [i, summary] of summaries.entries()) await store.addVersion(owner, { projectId: p.id, summary, files: files(i + 1) });
  return p.id;
}
const numbers = async (projectId: string) =>
  (await db.select({ n: projectVersions.number }).from(projectVersions).where(eq(projectVersions.projectId, projectId))).map((r) => r.n).sort((a, b) => a - b);
const approve = (projectId: string, code: string) => db.insert(customSectionReviews).values({ projectId, ownerId: "alice", slug: "s", hash: versionCustomHash(custom(code))!, status: "approved", sections: [], preview: {} });

describe("pruneVersions", () => {
  it("deletes old look and blocks versions only, keeping the last 30, AI changes and the live version", async () => {
    // 1: template, 2..41: looks and blocks (alternating), 42: an AI change; 41 + 1 = 42 versions.
    const summaries = ["template:cafe", ...Array.from({ length: 40 }, (_, i) => (i % 2 ? "block:menu" : "look:warm")), "Changed the hero"];
    const id = await project("alice", summaries);
    const sites = new DbSiteStore(db);
    await sites.reserve("alice", id, "selam", "vercel");
    // Version 5 is live (published), version 7 was published before.
    await sites.savePublished("alice", { projectId: id, slug: "selam", provider: "vercel", providerProjectId: "p", url: "https://selam.example", publishedVersion: 7, lastDeploymentId: "d", publishedAt: new Date() });
    await sites.savePublished("alice", { projectId: id, slug: "selam", provider: "vercel", providerProjectId: "p", url: "https://selam.example", publishedVersion: 5, lastDeploymentId: "d", publishedAt: new Date() });
    const other = await project("bob", Array.from({ length: 10 }, () => "look:bold"));

    // Versions up to 42 - 30 = 12 may go: 2..12 except 5 and 7 (published) → 9 deleted.
    expect(await pruneVersions(db)).toEqual({ deleted: 9, more: false });
    expect(await numbers(id)).toEqual([1, 5, 7, ...Array.from({ length: KEEP_LAST }, (_, i) => 13 + i)]);
    // A project with fewer than 30 versions is untouched, and numbering goes on from the newest.
    expect(await numbers(other)).toHaveLength(10);
    expect((await store.addVersion("alice", { projectId: id, summary: "look:calm", files: {} })).number).toBe(43);
    expect((await pruneVersions(db)).deleted).toBe(1);
  });

  it("keeps only the newest version with each approved set of special sections", async () => {
    // 2, 4, 6: approved code; 3: rejected code; the rest have none.
    const files = (i: number) => (i === 2 || i === 4 || i === 6 ? custom("approved code") : i === 3 ? custom("rejected code") : { "src/site.json": "{}" });
    const id = await project("alice", Array.from({ length: 40 }, () => "block:custom"), files);
    expect((await db.select({ h: projectVersions.customHash }).from(projectVersions).where(eq(projectVersions.number, 2)))[0]!.h).toBe(versionCustomHash(custom("approved code")));
    await approve(id, "approved code");
    await db.insert(customSectionReviews).values({ projectId: id, ownerId: "alice", slug: "s", hash: versionCustomHash(custom("rejected code"))!, status: "rejected", sections: [], preview: {} });
    // 1..10 may go; 6 is the newest approved one: 9 deleted.
    expect((await pruneVersions(db)).deleted).toBe(9);
    expect((await numbers(id)).slice(0, 2)).toEqual([6, 11]);
  });

  it("keeps one-tap versions saved with special sections before their hash was stored", async () => {
    const id = await project("alice", Array.from({ length: 35 }, () => "look:warm"));
    await db.update(projectVersions).set({ customHash: "legacy" }).where(eq(projectVersions.number, 3));
    expect((await pruneVersions(db)).deleted).toBe(4);
    expect((await numbers(id)).slice(0, 2)).toEqual([3, 6]);
  });

  it("works through a large backlog in batches, kept versions not slowing it down", async () => {
    // 200 projects × 100 one-tap versions; every tenth project has approved special sections.
    const hash = versionCustomHash(custom("approved code"))!;
    const ids: string[] = [];
    for (let p = 0; p < 200; p++) ids.push((await db.insert(projects).values({ ownerId: "alice", name: `P${p}`, locale: "en" }).returning({ id: projects.id }))[0]!.id);
    for (const [p, projectId] of ids.entries()) {
      await db.insert(projectVersions).values(
        Array.from({ length: 100 }, (_, i) => ({ projectId, ownerId: "alice", number: i + 1, summary: i % 2 ? "block:x" : "look:y", files: { "src/site.json": "{}" }, customHash: p % 10 === 0 && i < 50 ? hash : null })),
      );
      if (p % 10 === 0) await db.insert(customSectionReviews).values({ projectId, ownerId: "alice", slug: `s${p}`, hash, status: "approved", sections: [], preview: {} });
    }
    const started = Date.now();
    const result = await pruneVersions(db);
    // 70 per project may go, except the newest approved one (number 50) in every tenth project.
    expect(result).toEqual({ deleted: 200 * 70 - 20, more: false });
    expect(Date.now() - started).toBeLessThan(20_000);
    expect(await numbers(ids[0]!)).toEqual([50, ...Array.from({ length: 30 }, (_, i) => 71 + i)]);
    expect(await pruneVersions(db)).toEqual({ deleted: 0, more: false });
  }, 120_000);
});
