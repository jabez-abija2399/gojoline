import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { liveOrderSite } from "./site";

const cafe = readFileSync("templates/site/presets/cafe.json", "utf8");

describe("the live site for orders", () => {
  it("reads the published version's site.json once for the catalogue and the settings, and skips the site lookup when the version is known", async () => {
    let reads = 0;
    let lookups = 0;
    const deps = {
      sites: { getByProject: async () => (lookups++, { status: "published", publishedVersion: 3 }) } as never,
      projects: { versionFile: async (_o: string, _p: string, v: number) => (reads++, v === 3 ? cafe : null) } as never,
    };
    const a = await liveOrderSite(deps, "alice", "p-site-test", 3);
    expect(a).toMatchObject({ ordering: true, delivery: true });
    expect(a!.items.some((i) => i.key === "macchiato")).toBe(true);
    expect(lookups).toBe(0);
    expect(reads).toBe(1);
    // Cached per version: no read on the next order; without a version the site is looked up once.
    await liveOrderSite(deps, "alice", "p-site-test", 3);
    await liveOrderSite(deps, "alice", "p-site-test");
    expect(reads).toBe(1);
    expect(lookups).toBe(1);
  });
});
