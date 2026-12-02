import { beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import type { Database } from "@/lib/db/client";
import { customSectionReviews, projectVersions } from "@/lib/db/schema";
import { reviewHash, reviewSections } from "@/lib/custom-section/review";
import { DbSiteStore } from "@/lib/sites/db-store";
import { makeUser, testDb } from "@/test/db";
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

    const deleted = await pruneVersions(db);
    const left = await numbers(id);
    // Versions up to 42 - 30 = 12 may go: 2..12 except 5 and 7 (published) → 9 deleted.
    expect(deleted).toBe(9);
    expect(left).toEqual([1, 5, 7, ...Array.from({ length: KEEP_LAST }, (_, i) => 13 + i)]);
    // A project with fewer than 30 versions is untouched, and numbering goes on from the newest.
    expect(await numbers(other)).toHaveLength(10);
    expect((await store.addVersion("alice", { projectId: id, summary: "look:calm", files: {} })).number).toBe(43);
    expect(await pruneVersions(db)).toBe(1);
  });

  it("keeps versions whose special sections an admin approved", async () => {
    const files = (i: number) => (i === 2 ? custom("approved code") : i === 3 ? custom("rejected code") : { "src/site.json": "{}" });
    const id = await project("alice", Array.from({ length: 35 }, () => "block:custom"), files);
    const hash = (code: string) => reviewHash(reviewSections(custom(code)));
    await db.insert(customSectionReviews).values([
      { projectId: id, ownerId: "alice", slug: "s", hash: hash("approved code"), status: "approved", sections: [], preview: {} },
      { projectId: id, ownerId: "alice", slug: "s", hash: hash("rejected code"), status: "rejected", sections: [], preview: {} },
    ]);
    expect(await pruneVersions(db)).toBe(4);
    expect((await numbers(id)).slice(0, 2)).toEqual([2, 6]);
  });
});
