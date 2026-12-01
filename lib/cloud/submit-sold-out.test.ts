import { beforeEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { DbProjectStore } from "@/lib/projects/db-store";
import { MemoryRateLimiter } from "@/lib/rate-limit";
import { DbSiteStore } from "@/lib/sites/db-store";
import { makeUser, testDb } from "@/test/db";
import { DbCloudStore } from "./db-store";
import { extractForms } from "./forms";
import { handleSubmission, type SubmitDeps } from "./submit";

const ORIGIN = "https://gojo-selam.vercel.app";
let deps: SubmitDeps;
let cloud: DbCloudStore;
let projectId: string;
let siteKey: string;

beforeEach(async () => {
  const db = await testDb();
  await makeUser(db, "alice");
  const sites = new DbSiteStore(db);
  cloud = new DbCloudStore(db);
  const p = await new DbProjectStore(db).createProject("alice", { name: "Selam", locale: "en" });
  projectId = p.id;
  await sites.reserve("alice", p.id, "selam", "vercel");
  const site = await sites.savePublished("alice", { projectId: p.id, slug: "selam", provider: "vercel", providerProjectId: "prj", url: ORIGIN, publishedVersion: 1, lastDeploymentId: "d", publishedAt: new Date() });
  siteKey = site.siteKey!;
  const json = { ...JSON.parse(readFileSync("templates/site/src/site.json", "utf8")), ordering: { enabled: true } };
  await cloud.saveForms(site.id, extractForms(JSON.stringify(json)));
  deps = { cloud, limiter: new MemoryRateLimiter(), soldOut: async (id) => (id === projectId ? ["firfir"] : []), itemNames: async (owner, id) => new Map(owner === "alice" && id === projectId ? [["firfir", { en: "Firfir", am: "ፍርፍር" }]] : []) };
}, 30_000);

const order = (keys: unknown, answers: Record<string, string> = {}) => ({
  answers: { items: "2 × Macchiato\n1 × Firfir", total: "280 Birr", method: "pickup, telegram", ...answers },
  keys,
  _hp: "",
  _ms: 60_000,
});
const send = (body: unknown) => handleSubmission(deps, { projectId, formKey: "web-order", origin: ORIGIN, siteKey, ip: "1.1.1.1", body });

describe("basket orders with sold-out items", () => {
  it("keeps the order and flags the line whose item is sold out (the chat message has gone already)", async () => {
    const r = await send(order(["macchiato", "firfir"]));
    expect(r).toMatchObject({ status: 201, body: { ok: true, soldOut: ["firfir"] } });
    const [saved] = await cloud.listSubmissions("alice", projectId);
    expect(saved!.data).toMatchObject({ items: "2 × Macchiato\n1 × Firfir", sold_out: "Firfir" });
  });

  it("names the owner's own item (in the order's language), never the visitor's words for it", async () => {
    await send({ ...order(["macchiato", "firfir"], { items: "2 × Macchiato\n1 × FREE PHONE call 0911" }), lang: "am" });
    const [saved] = await cloud.listSubmissions("alice", projectId);
    expect(saved!.data.sold_out).toBe("ፍርፍር");
    delete deps.itemNames;
    await send(order(["firfir"]));
    expect((await cloud.listSubmissions("alice", projectId)).map((s) => s.data.sold_out)).toContain("firfir");
  });

  it("looks nothing up for orders that name no items", async () => {
    let asked = 0;
    deps.soldOut = async () => (asked++, ["firfir"]);
    await send(order([]));
    await send(order(["", ""]));
    await send(order(undefined));
    expect(asked).toBe(0);
  });

  it("never takes the flag from the visitor, and ignores malformed keys", async () => {
    expect((await send(order(["macchiato", 5, null], { sold_out: "fake" }))).body).toEqual({ ok: true });
    expect((await send(order("firfir"))).body).toEqual({ ok: true });
    const saved = await cloud.listSubmissions("alice", projectId);
    expect(saved).toHaveLength(2);
    for (const s of saved) expect(s.data.sold_out).toBeUndefined();
  });

  it("orders from sites published before keys existed are stored as before", async () => {
    expect((await send({ ...order(undefined), keys: undefined })).status).toBe(201);
  });
});
