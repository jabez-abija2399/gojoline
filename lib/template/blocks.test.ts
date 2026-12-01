import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { addSiteBlock, type BuilderDeps } from "@/lib/builder/service";
import { en } from "@/lib/i18n/messages/en";
import { am } from "@/lib/i18n/messages/am";
import { MemoryLock } from "@/lib/lock";
import { MemoryProjectStore } from "@/lib/projects/memory-store";
import { DemoLLMProvider } from "@/lib/providers/llm/demo";
import { MemoryUsageLogger } from "@/lib/providers/llm/usage-log";
import { MemorySandboxProvider } from "@/lib/providers/sandbox/memory";
import { hasExampleDetails } from "@/lib/publish/service";
import { presetSiteJson } from "@/lib/template/presets";
import type { Section } from "@/templates/site/src/lib/types";
import { BLOCK_IDS, MAX_SECTIONS, addBlock, blockCatalogue, suggestedPosition } from "./blocks";

const starter = readFileSync("templates/site/src/site.json", "utf8");
const today = "2026-12-01";

/** A finished site with nothing left to fill: the café with real details and no template examples. */
function realSite(languages: ("en" | "am")[] = ["en", "am"]) {
  const site = JSON.parse(starter) as { languages: string[]; business: Record<string, unknown>; pages: { path: string; sections: Section[] }[] };
  site.languages = languages;
  site.business = { phone: "+251 912 345 678", address: { en: "Bole, Addis Ababa" } };
  return JSON.stringify(site);
}
const home = (json: string) => (JSON.parse(json) as { pages: { path: string; sections: Section[] }[] }).pages.find((p) => p.path === "/")!.sections;

describe("adding a block", () => {
  it.each(BLOCK_IDS.map((id) => [id]))("%s: valid, in the site's languages, and publishing waits for its placeholders", (id) => {
    for (const languages of [["en"], ["am"], ["en", "am"]] as ("en" | "am")[][]) {
      const site = realSite(languages);
      // The base site itself is publishable (map blocks need no place when there is an address).
      expect(hasExampleDetails(site)).toBe(false);
      const r = addBlock(site, { block: id, page: "/", today });
      expect(r.ok).toBe(true);
      if (!r.ok) continue;
      const added = home(r.siteJson)[r.position]!;
      // Text only in the site's languages.
      for (const lang of ["en", "am"] as const) expect(JSON.stringify(added).includes(`"${lang}":`)).toBe(languages.includes(lang));
      // Customer reviews have nothing to fill (their reviews come from customers).
      if (id !== "map" && id !== "reviews") expect(hasExampleDetails(r.siteJson)).toBe(true);
      // Without an address, the map asks for the place too.
      const noAddress = JSON.parse(site);
      delete noAddress.business.address;
      const r2 = addBlock(JSON.stringify(noAddress), { block: id, page: "/", today });
      expect(r2.ok && hasExampleDetails(r2.siteJson)).toBe(id !== "reviews");
    }
  });

  it("goes above the page's closing sections, below the top banner; contact and map go last", () => {
    const s = (type: Section["type"]) => ({ type }) as Section;
    expect(suggestedPosition([s("hero"), s("about"), s("cta"), s("contact")], "faq")).toBe(2);
    expect(suggestedPosition([s("hero"), s("about")], "faq")).toBe(2);
    expect(suggestedPosition([s("hero"), s("contact")], "faq")).toBe(1);
    expect(suggestedPosition([s("about"), s("contact")], "faq")).toBe(1);
    expect(suggestedPosition([s("contact")], "faq")).toBe(0);
    // Contact and map go last, but above a closing call to action.
    expect(suggestedPosition([s("hero"), s("cta")], "contact")).toBe(1);
    expect(suggestedPosition([s("hero"), s("contact"), s("cta"), s("cta")], "map")).toBe(2);
    expect(suggestedPosition([s("hero"), s("contact")], "map")).toBe(2);
  });

  it("keeps everything else as written, and goes where the owner chose", () => {
    const before = home(starter);
    const r = addBlock(starter, { block: "faq", page: "/", position: 1, today });
    expect(r.ok && r.position).toBe(1);
    if (!r.ok) return;
    const after = home(r.siteJson);
    expect(after[1]!.type).toBe("faq");
    expect([after[0], ...after.slice(2)]).toEqual(before);
    expect({ ...JSON.parse(r.siteJson), pages: null }).toEqual({ ...JSON.parse(starter), pages: null });
    // A position past the end is the end.
    const end = addBlock(starter, { block: "faq", page: "/", position: 29, today });
    expect(end.ok && end.position).toBe(before.length);
  });

  it("never gives two sections on a page the same anchor", () => {
    let json = starter;
    for (let i = 0; i < 3; i++) {
      const r = addBlock(json, { block: "faq", page: "/", today });
      if (!r.ok) throw new Error(r.error);
      json = r.siteJson;
    }
    const ids = home(json).filter((s) => s.type === "faq").map((s) => s.id ?? "faq");
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain("faq-2");
  });

  it("refuses a page the site doesn't have, an unknown block, a full page and a broken site", () => {
    expect(addBlock(starter, { block: "faq", page: "/nope", today })).toEqual({ ok: false, error: "no_page" });
    expect(addBlock(starter, { block: "nope", page: "/", today })).toEqual({ ok: false, error: "unknown_block" });
    expect(addBlock("{", { block: "faq", page: "/", today })).toEqual({ ok: false, error: "invalid_site" });
    expect(addBlock(JSON.stringify({ pages: [] }), { block: "faq", page: "/", today })).toEqual({ ok: false, error: "invalid_site" });
    const full = JSON.parse(starter);
    full.pages[0].sections = Array.from({ length: MAX_SECTIONS }, () => ({ type: "contact", heading: { en: "Hi" } }));
    expect(addBlock(JSON.stringify(full), { block: "faq", page: "/", today })).toEqual({ ok: false, error: "full" });
  });

  it("works on every industry template", () => {
    for (const id of ["cafe", "hotel", "worship", "school", "agency", "estate"] as const) {
      const json = presetSiteJson(id);
      for (const block of BLOCK_IDS) expect(addBlock(json, { block, page: "/", today }).ok, `${id} ${block}`).toBe(true);
    }
  });

  it("the gallery lists the blocks and each page's sections", () => {
    const c = blockCatalogue(starter)!;
    expect(c.blocks.map((b) => b.id)).toEqual(BLOCK_IDS);
    expect(c.blocks.find((b) => b.id === "team")!.type).toBe("cards");
    expect(c.blocks.find((b) => b.id === "faq")!.type).toBe("faq");
    expect(c.pages.map((p) => p.path)).toEqual(["/", "/menu"]);
    expect(c.pages[0]!.sections[0]).toEqual({ type: "hero", label: expect.objectContaining({ en: expect.any(String) }) });
    expect(blockCatalogue("nope")).toBeNull();
  });

  it("every block has a chat suggestion in English and Amharic", () => {
    for (const id of BLOCK_IDS) {
      expect(en.builder.blocksAsk[id], id).toBeTruthy();
      expect((am.builder.blocksAsk as Record<string, string>)[id], id).toMatch(/[ሀ-፿]/);
    }
  });
});

describe("addSiteBlock", () => {
  async function setup() {
    const deps = {
      store: new MemoryProjectStore(),
      sandboxes: new MemorySandboxProvider({ "src/site.json": starter }),
      llm: new DemoLLMProvider(),
      usage: new MemoryUsageLogger(),
      model: "claude-opus-5-5",
      lock: new MemoryLock(),
    } as unknown as BuilderDeps;
    const p = (await deps.store.createProject("u", { name: "", locale: "en" })).id;
    await deps.store.addVersion("u", { projectId: p, summary: "first", files: { "src/site.json": starter } });
    return { deps, p };
  }

  it("saves a new version with the block, so going back a version takes it away", async () => {
    const { deps, p } = await setup();
    const r = await addSiteBlock(deps, { ownerId: "u", projectId: p, block: "faq", page: "/", today });
    expect(r.ok).toBe(true);
    const versions = await deps.store.listVersions("u", p);
    expect(versions.map((v) => v.summary)).toEqual(["block:faq", "first"]);
    const latest = await deps.store.latestVersion("u", p);
    expect(home(latest!.files["src/site.json"]!).some((s) => s.type === "faq")).toBe(true);
    expect(home((await deps.store.getVersion("u", p, 1))!.files["src/site.json"]!).some((s) => s.type === "faq")).toBe(false);
    // No AI was called.
    expect((deps.usage as MemoryUsageLogger).records).toHaveLength(0);
  });

  it("waits for a change in progress, and another owner can't add to the site", async () => {
    const { deps, p } = await setup();
    const token = await deps.lock.acquire(`project:${p}`, 60_000);
    expect(await addSiteBlock(deps, { ownerId: "u", projectId: p, block: "faq", page: "/", today })).toEqual({ ok: false, error: "busy" });
    await deps.lock.release(`project:${p}`, token!);
    expect(await addSiteBlock(deps, { ownerId: "someone-else", projectId: p, block: "faq", page: "/", today })).toEqual({ ok: false, error: "no_version" });
    expect((await deps.store.listVersions("u", p)).length).toBe(1);
  });

  it("doesn't save a site that fails to build", async () => {
    const { deps, p } = await setup();
    const broken = starter.replace('"Bole Buna House"', '"BROKEN"');
    await deps.store.addVersion("u", { projectId: p, summary: "x", files: { "src/site.json": broken } });
    const r = await addSiteBlock(deps, { ownerId: "u", projectId: p, block: "faq", page: "/", today });
    expect(r).toEqual({ ok: false, error: "build_failed" });
  });
});
