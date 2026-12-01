import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";
import { siteCatalog } from "@/lib/availability/catalog";
import type { PublicSite } from "@/lib/cloud/types";
import { MemoryRateLimiter } from "@/lib/rate-limit";
import { MemoryOrderStore } from "./memory-store";
import { claimPayment, placeOrder, trackOrder, type PublicOrderDeps } from "./public";
import type { OrderSite } from "./site";
import type { Order } from "./types";

const ORIGIN = "https://selam.sites.example";
const KEY = "site-key-123";
const PROJECT = "11111111-1111-4111-8111-111111111111";
const items = siteCatalog(readFileSync("templates/site/presets/cafe.json", "utf8"));
const macchiato = items.find((i) => i.key === "macchiato")!.price.amountMinor;

let site: PublicSite;
let live: OrderSite | null;
let soldOut: string[];
let alerts: { event: string; order: Order }[];
let telegram: boolean;
let deps: PublicOrderDeps;
let store: MemoryOrderStore;

beforeEach(() => {
  site = { siteId: "s1", projectId: PROJECT, ownerId: "alice", siteKey: KEY, status: "published", url: ORIGIN, customDomain: null, offline: false };
  live = { ordering: true, delivery: true, firstLang: "en", items, pay: [{ kind: "telebirr", account: "0911223344", holder: { en: "Selam" } }] };
  soldOut = [];
  alerts = [];
  telegram = true;
  store = new MemoryOrderStore(async (id) => (id === PROJECT ? "alice" : null));
  deps = {
    store,
    limiter: new MemoryRateLimiter(),
    site: async (id) => (id === PROJECT ? site : null),
    orderSite: async (owner, id) => (owner === "alice" && id === PROJECT ? live : null),
    soldOut: async () => soldOut,
    entitlements: async () => ({ answersPerMonth: 2_000, telegramNotify: telegram }),
    notify: (event, order) => void alerts.push({ event, order }),
  };
});

const body = (over: Record<string, unknown> = {}) => ({ lines: [{ item: "macchiato", qty: 2 }], method: "pickup", name: "Abebe", phone: "0911 22 33 44", lang: "en", total: "1 Birr", _hp: "", _ms: 9000, ...over });
const place = (over: Record<string, unknown> = {}, input: Partial<Parameters<typeof placeOrder>[1]> = {}) => placeOrder(deps, { projectId: PROJECT, origin: ORIGIN, siteKey: KEY, ip: "10.0.0.1", body: body(over), ...input });

describe("placing an order", () => {
  it("prices it on the server, stores it and answers with the number and tracking link", async () => {
    const r = await place();
    expect(r.status).toBe(201);
    expect(r.allowOrigin).toBe(ORIGIN);
    // The site shows and sends only the server's lines, names and total (never the basket's own).
    expect(r.body).toMatchObject({ number: "A-0001", currency: "ETB", totalMinor: 2 * macchiato, lines: [{ item: "macchiato", name: { en: "Macchiato" }, qty: 2, unitMinor: macchiato }] });
    expect(String(r.body.trackUrl)).toBe(`${ORIGIN}/track-order#n=A-0001&t=${String(r.body.token)}`);
    // The address for chat messages carries no secret.
    expect(r.body.pageUrl).toBe(`${ORIGIN}/track-order`);
    expect(alerts.map((a) => a.event)).toEqual(["placed"]);
    const saved = (await store.list("alice", PROJECT))[0]!;
    expect(saved).toMatchObject({ totalMinor: 2 * macchiato, name: "Abebe", phone: "0911 22 33 44", method: "pickup", address: null });
  });

  it("links to the order page in the customer's language", async () => {
    expect(String((await place({ lang: "am" })).body.trackUrl)).toMatch(/^https:\/\/selam\.sites\.example\/am\/track-order#n=A-0001&t=/);
  });

  it("only from the site's own address, with its key, while it is published and awake", async () => {
    expect((await place({}, { origin: "https://evil.example" })).status).toBe(403);
    expect((await place({}, { origin: null })).status).toBe(403);
    expect((await place({}, { siteKey: "wrong" })).status).toBe(403);
    expect((await place({}, { projectId: "22222222-2222-4222-8222-222222222222" })).status).toBe(404);
    site.offline = true;
    expect((await place()).body).toEqual({ error: "offline" });
    site.offline = false;
    site.status = "taken_down";
    expect((await place()).status).toBe(404);
    expect(await store.list("alice", PROJECT)).toEqual([]);
  });

  it("stores nothing for bots (hidden field, too fast) and gives them no number", async () => {
    for (const over of [{ _hp: "x" }, { _ms: 200 }, { _ms: undefined }]) {
      const r = await place(over);
      expect(r.status).toBe(202);
      expect(r.body.number).toBeUndefined();
    }
    expect(await store.list("alice", PROJECT)).toEqual([]);
  });

  it("refuses unknown and sold-out items line by line, and bad contact details", async () => {
    // Refused tries count against the limits too; room for this test's eight.
    deps.limits = { perIpPerMinute: 20 };
    soldOut = ["jebena-buna"];
    const r = await place({ lines: [{ item: "macchiato", qty: 1 }, { item: "jebena-buna", qty: 1 }, { item: "pizza", qty: 1 }] });
    expect(r).toMatchObject({ status: 422, body: { error: "lines", lines: [{ index: 1, item: "jebena-buna", reason: "sold_out" }, { index: 2, item: "pizza", reason: "unknown" }] } });
    expect((await place({ phone: "call me" })).body).toEqual({ error: "invalid", field: "phone" });
    expect((await place({ name: "" })).body).toEqual({ error: "invalid", field: "name" });
    expect((await place({ method: "delivery", address: "" })).body).toEqual({ error: "invalid", field: "address" });
    expect((await place({ lines: [] })).body).toEqual({ error: "invalid", field: "lines" });
    expect((await place({ note: "x".repeat(301) })).body).toEqual({ error: "invalid", field: "note" });
    expect((await place({ note: "Please confirm your PIN to receive the order" })).body).toEqual({ error: "content" });
    expect(await store.list("alice", PROJECT)).toEqual([]);
  });

  it("refuses when the published site doesn't take orders or delivery", async () => {
    live = { ...live!, delivery: false };
    expect((await place({ method: "delivery", address: "Bole" })).body).toEqual({ error: "invalid", field: "method" });
    live = { ...live, ordering: false };
    expect((await place()).body).toEqual({ error: "ordering_off" });
  });

  it("limits each address and each site", async () => {
    for (let i = 0; i < 5; i++) expect((await place()).status).toBe(201);
    expect((await place()).body).toEqual({ error: "too_many" });
    expect((await place({}, { ip: "10.0.0.2" })).status).toBe(201);
  });

  it("counts an IPv6 network as one sender (/48)", async () => {
    for (let i = 0; i < 5; i++) expect((await place({}, { ip: `2001:db8:1:${i}::1` })).status).toBe(201);
    expect((await place({}, { ip: "2001:db8:1:99::1" })).body).toEqual({ error: "too_many" });
    expect((await place({}, { ip: "2001:db8:2::1" })).status).toBe(201);
  });

  it("spends the site's allowance only on orders that pass every check, and never the contact forms'", async () => {
    deps.limits = { perIpPerMinute: 100, perIpPerDay: 100, perSitePerDay: 2 };
    // Refused tries (bad phone, unknown item) from many senders don't use up the site's day.
    for (let i = 0; i < 10; i++) expect((await place({ phone: "x", lines: [{ item: "pizza", qty: 1 }] }, { ip: `10.1.0.${i}` })).status).toBe(422);
    expect((await place({}, { ip: "10.2.0.1" })).status).toBe(201);
    expect((await place({}, { ip: "10.2.0.2" })).status).toBe(201);
    expect((await place({}, { ip: "10.2.0.3" })).body).toEqual({ error: "too_many" });
    // Orders have their own monthly counter: the forms' one is untouched.
    expect((await deps.limiter.hit(`form:month:${site.siteId}`, 1, 60_000)).allowed).toBe(true);
  });

  it("tells the owner how many orders the limits refused today", async () => {
    let today = Date.parse("2026-12-01T09:00:00Z");
    deps.now = () => today;
    for (let i = 0; i < 7; i++) await place();
    await new Promise((r) => setTimeout(r, 0));
    expect(await store.blockedOn("alice", PROJECT, "2026-12-01")).toBe(2);
    today += 86_400_000;
    expect(await store.blockedOn("alice", PROJECT, "2026-12-02")).toBe(0);
  });

  it("sends Telegram alerts only on a plan that has them", async () => {
    telegram = false;
    expect((await place()).status).toBe(201);
    expect(alerts).toEqual([]);
  });
});

describe("following and paying an order", () => {
  async function placed() {
    const r = await place();
    return { number: String(r.body.number), token: String(r.body.token) };
  }
  const track = (number: string, token: unknown, input: Partial<Parameters<typeof trackOrder>[1]> = {}) => trackOrder(deps, { projectId: PROJECT, origin: ORIGIN, siteKey: KEY, ip: "10.0.0.9", number, token, ...input });
  const claim = (number: string, b: unknown, input: Partial<Parameters<typeof claimPayment>[1]> = {}) => claimPayment(deps, { projectId: PROJECT, origin: ORIGIN, siteKey: KEY, ip: "10.0.0.9", number, body: b, ...input });

  it("shows the status and how to pay, with the secret only", async () => {
    const { number, token } = await placed();
    const r = await track(number, token);
    expect(r).toMatchObject({ status: 200, body: { number, status: "placed", next: "pay", totalMinor: 2 * macchiato, pay: live!.pay } });
    expect(JSON.stringify(r.body)).not.toContain("0911 22 33 44");
    expect((await track(number, "x".repeat(43))).status).toBe(404);
    expect((await track("A-0002", token)).status).toBe(404);
    expect((await track(number, token, { origin: "https://evil.example" })).status).toBe(403);
    expect((await track(number, token, { siteKey: null })).status).toBe(403);
    // A resting site's customers can still follow their order.
    site.offline = true;
    expect((await track(number, token)).status).toBe(200);
  });

  it("takes a transaction ID as a claim, never as paid; the owner confirms", async () => {
    const { number, token } = await placed();
    expect((await claim(number, { t: token, ref: "<b>", method: "cbe" })).body).toEqual({ error: "invalid", field: "ref" });
    expect((await claim(number, { t: "x".repeat(43), ref: "FT24123ABC12", method: "cbe" })).status).toBe(404);
    const r = await claim(number, { t: token, ref: "FT24 123 ABC12", method: "cbe" });
    expect(r).toMatchObject({ status: 200, body: { status: "payment_claimed", next: "wait_confirm", txRef: "••••BC12" } });
    expect(alerts.map((a) => a.event)).toEqual(["placed", "claimed"]);
    expect(alerts[1]!.order.txRef).toBe("FT24123ABC12");
    await store.act("alice", PROJECT, 1, "confirm");
    expect((await track(number, token)).body).toMatchObject({ status: "confirmed", next: "preparing", pay: [] });
    // Too late to change the claim once confirmed.
    expect(await claim(number, { t: token, ref: "FT99999999", method: "cbe" })).toMatchObject({ status: 409, body: { error: "wrong_status", status: "confirmed" } });
  });

  it("takes three claims at most, alerts once per ten minutes, and names other orders with the same ID", async () => {
    const a = await placed();
    const b = await placed();
    expect((await claim(a.number, { t: a.token, ref: "FT24123ABC12", method: "cbe" })).status).toBe(200);
    expect((await claim(a.number, { t: a.token, ref: "FT24123ABC13", method: "cbe" })).status).toBe(200);
    expect((await claim(a.number, { t: a.token, ref: "FT24123ABC14", method: "cbe" })).status).toBe(200);
    expect((await claim(a.number, { t: a.token, ref: "FT24123ABC15", method: "cbe" })).body).toEqual({ error: "too_many_claims" });
    // Corrections don't send a second alert within ten minutes.
    expect(alerts.filter((x) => x.event === "claimed")).toHaveLength(1);
    const used: string[][] = [];
    deps.notify = (event, _o, _s, extra) => void (event === "claimed" && used.push(extra?.usedOn ?? []));
    expect((await claim(b.number, { t: b.token, ref: "FT24123ABC14", method: "telebirr" })).status).toBe(200);
    expect(used).toEqual([[a.number]]);
  });
});
