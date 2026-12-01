import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DbProjectStore } from "@/lib/projects/db-store";
import { MemoryProjectStore } from "@/lib/projects/memory-store";
import { MemorySiteStore } from "@/lib/sites/memory-store";
import { makeUser, testDb } from "@/test/db";
import { DbSiteStore } from "@/lib/sites/db-store";
import { DbSiteSettingsStore } from "@/lib/site-info/store";
import { formatPrice } from "@/templates/site/src/lib/i18n";
import { siteCatalog } from "./catalog";
import { itemKey, MAX_SOLD_OUT, parseItemKeys } from "./keys";
import { itemPrice } from "./price";
import { soldOutLines, soldOutPatch } from "./public";
import { keepPublishedItems, ownerAvailability, setItemSoldOut, type AvailabilityDeps } from "./service";
import { DbAvailabilityStore, MemoryAvailabilityStore, type AvailabilityStore } from "./store";

const starter = readFileSync("templates/site/src/site.json", "utf8");

describe("keys and catalog", () => {
  it("lists the starter's priced items once, keyed, with their category", () => {
    const items = siteCatalog(starter);
    expect(items.map((i) => i.key)).toEqual(["buna-traditional", "macchiato", "full-coffee-ceremony", "firfir", "chechebsa", "fresh-juice"]);
    expect(items[1]).toMatchObject({ name: { en: "Macchiato", am: "ማኪያቶ" }, price: { amountMinor: 5000, currency: "ETB" } });
    for (const i of items) expect(itemKey.safeParse(i.key).success).toBe(true);
  });

  it("gives nothing for content that isn't a site", () => {
    expect(siteCatalog(null)).toEqual([]);
    expect(siteCatalog("{oops")).toEqual([]);
    expect(siteCatalog(JSON.stringify({ pages: [{ sections: [{ type: "menu", categories: "x" }] }] }))).toEqual([]);
  });

  it("checks keys: well-formed, unique, capped", () => {
    expect(parseItemKeys(["macchiato", "macchiato", "ማኪያቶ", "Bad Key", "-x", 7, "a".repeat(65)])).toEqual(["macchiato", "ማኪያቶ"]);
    expect(parseItemKeys("macchiato")).toEqual([]);
    expect(parseItemKeys(Array.from({ length: 400 }, (_, i) => `item-${i}`))).toHaveLength(MAX_SOLD_OUT);
  });

  it("formats prices exactly as the site does", () => {
    for (const p of [{ amountMinor: 5000, currency: "ETB" as const }, { amountMinor: 123456, currency: "ETB" as const }, { amountMinor: 1250, currency: "USD" as const }]) {
      for (const lang of ["en", "am"] as const) expect(itemPrice(p, lang)).toBe(formatPrice(p, lang));
    }
  });
});

describe("public answer", () => {
  it("says nothing when nothing is sold out, else the checked keys", () => {
    expect(soldOutPatch([])).toEqual({});
    expect(soldOutPatch(undefined)).toEqual({});
    expect(soldOutPatch(["macchiato", "<script>"])).toEqual({ soldOut: ["macchiato"] });
  });

  it("finds an order's sold-out lines by position", () => {
    expect(soldOutLines(["macchiato", "firfir", 3], ["firfir"])).toEqual([{ index: 1, key: "firfir" }]);
    expect(soldOutLines("firfir", ["firfir"])).toEqual([]);
    expect(soldOutLines(["firfir"], [])).toEqual([]);
  });
});

async function stores(): Promise<[string, AvailabilityStore, string][]> {
  const db = await testDb();
  await makeUser(db, "alice");
  await makeUser(db, "bob");
  const p = await new DbProjectStore(db).createProject("alice", { name: "Selam", locale: "en" });
  return [
    ["db", new DbAvailabilityStore(db), p.id],
    ["memory", new MemoryAvailabilityStore(), p.id],
  ];
}

describe("availability stores", () => {
  it("keep marks per owner and project; another owner can't read or change them", async () => {
    for (const [name, store, projectId] of await stores()) {
      expect(await store.set("alice", projectId, "macchiato", true), name).toBe("ok");
      expect(await store.set("alice", projectId, "macchiato", true), name).toBe("ok");
      await store.set("alice", projectId, "firfir", true);
      expect(await store.soldOut("alice", projectId), name).toEqual(["macchiato", "firfir"]);
      expect(await store.soldOut("bob", projectId), name).toEqual([]);
      await store.set("bob", projectId, "tea", true);
      await store.set("bob", projectId, "macchiato", false);
      expect(await store.publicSoldOut(projectId), name).toEqual(["macchiato", "firfir"]);
      await store.set("alice", projectId, "macchiato", false);
      expect(await store.publicSoldOut(projectId), name).toEqual(["firfir"]);
      await store.keepOnly("bob", projectId, []);
      expect(await store.publicSoldOut(projectId), name).toEqual(["firfir"]);
      await store.keepOnly("alice", projectId, ["macchiato"]);
      expect(await store.publicSoldOut(projectId), name).toEqual([]);
    }
  }, 30_000);

  it("refuse more than the cap", async () => {
    const store = new MemoryAvailabilityStore();
    for (let i = 0; i < MAX_SOLD_OUT; i++) await store.set("alice", "p", `item-${i}`, true);
    expect(await store.set("alice", "p", "one-more", true)).toBe("full");
    expect(await store.set("alice", "p", "item-0", false)).toBe("ok");
  });
});

describe("owner switches", () => {
  async function setup(publish = true) {
    const projects = new MemoryProjectStore();
    const sites = new MemorySiteStore();
    const p = await projects.createProject("alice", { name: "Selam", locale: "en" });
    await projects.addVersion("alice", { projectId: p.id, files: { "src/site.json": starter }, summary: "v1" });
    if (publish) {
      await sites.reserve("alice", p.id, "selam", "memory");
      await sites.savePublished("alice", { projectId: p.id, slug: "selam", provider: "memory", providerProjectId: "x", url: "https://selam.example", publishedVersion: 1, lastDeploymentId: "d", publishedAt: new Date() });
    }
    const deps: AvailabilityDeps = { store: new MemoryAvailabilityStore(), sites, projects };
    return { deps, projectId: p.id };
  }

  it("list the live version's items and switch one", async () => {
    const { deps, projectId } = await setup();
    const r = await setItemSoldOut(deps, "alice", projectId, "macchiato", true);
    expect(r).toMatchObject({ ok: true, item: { key: "macchiato", soldOut: true } });
    const now = await ownerAvailability(deps, "alice", projectId);
    expect(now.live).toBe(true);
    expect(now.items.filter((i) => i.soldOut).map((i) => i.key)).toEqual(["macchiato"]);
    // Another owner sees nothing and can't switch.
    expect(await ownerAvailability(deps, "bob", projectId)).toEqual({ live: false, items: [] });
    expect(await setItemSoldOut(deps, "bob", projectId, "macchiato", false)).toEqual({ ok: false, error: "not_live" });
  });

  it("refuse items the live site doesn't have, and sites that aren't live", async () => {
    const { deps, projectId } = await setup();
    expect(await setItemSoldOut(deps, "alice", projectId, "pizza", true)).toEqual({ ok: false, error: "unknown_item" });
    const draft = await setup(false);
    expect(await setItemSoldOut(draft.deps, "alice", draft.projectId, "macchiato", true)).toEqual({ ok: false, error: "not_live" });
  });

  it("drop marks for items a new version no longer has", async () => {
    const { deps, projectId } = await setup();
    await setItemSoldOut(deps, "alice", projectId, "macchiato", true);
    await setItemSoldOut(deps, "alice", projectId, "firfir", true);
    await keepPublishedItems(deps.store, "alice", projectId, starter.replace('"en": "Firfir"', '"en": "Kinche"'));
    expect(await deps.store.publicSoldOut(projectId)).toEqual(["macchiato"]);
  });
});

describe("database: cap and the public entry", () => {
  it("refuses past the cap in one statement, and the public entry carries the keys in the same query", async () => {
    const db = await testDb();
    await makeUser(db, "alice");
    const p = await new DbProjectStore(db).createProject("alice", { name: "Selam", locale: "en" });
    const store = new DbAvailabilityStore(db);
    for (let i = 0; i < MAX_SOLD_OUT; i++) expect(await store.set("alice", p.id, `item-${i}`, true)).toBe("ok");
    expect(await store.set("alice", p.id, "one-more", true)).toBe("full");
    // Already marked: fine even at the cap.
    expect(await store.set("alice", p.id, "item-3", true)).toBe("ok");
    await store.keepOnly("alice", p.id, ["item-1", "item-2"]);
    const sites = new DbSiteStore(db);
    await sites.reserve("alice", p.id, "selam", "memory");
    await sites.savePublished("alice", { projectId: p.id, slug: "selam", provider: "memory", providerProjectId: "x", url: "https://selam.example", publishedVersion: 1, lastDeploymentId: "d", publishedAt: new Date() });
    const entry = await new DbSiteSettingsStore(db).publicEntry(p.id);
    expect(entry?.soldOut).toEqual(["item-1", "item-2"]);
    await store.keepOnly("alice", p.id, []);
    expect((await new DbSiteSettingsStore(db).publicEntry(p.id))?.soldOut).toEqual([]);
  }, 30_000);
});
