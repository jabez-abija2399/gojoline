import { describe, expect, it } from "vitest";
import { DbProjectStore } from "@/lib/projects/db-store";
import { makeUser, testDb } from "@/test/db";
import { DbOrderStore } from "./db-store";
import { MemoryOrderStore } from "./memory-store";
import { anonymiseOldOrders, ORDER_RETENTION_DAYS } from "./retention";
import { newOrderToken } from "./token";
import type { OrderStore, PlaceOrder } from "./types";

const DAY = 86_400_000;

function input(projectId: string, tokenHash: string, over: Partial<PlaceOrder> = {}): PlaceOrder {
  return {
    projectId,
    tokenHash,
    lines: [{ key: "macchiato", name: { en: "Macchiato", am: "ማኪያቶ" }, unitMinor: 5000, qty: 2 }],
    currency: "ETB",
    totalMinor: 10000,
    lang: "am",
    contact: { method: "delivery", name: "Abebe", phone: "0911223344", address: "Bole", note: "Ring twice" },
    ...over,
  };
}

/** Both stores, each with alice's and bob's sites. */
async function stores(): Promise<{ name: string; store: OrderStore; alice: string; bob: string; age: (id: string, at: Date) => Promise<void> }[]> {
  const db = await testDb();
  await makeUser(db, "alice");
  await makeUser(db, "bob");
  const projects = new DbProjectStore(db);
  const alice = (await projects.createProject("alice", { name: "Selam", locale: "en" })).id;
  const bob = (await projects.createProject("bob", { name: "Bob's", locale: "en" })).id;
  const owners = new Map([
    [alice, "alice"],
    [bob, "bob"],
  ]);
  const memory = new MemoryOrderStore(async (id) => owners.get(id) ?? null);
  const { sql } = await import("drizzle-orm");
  return [
    { name: "db", store: new DbOrderStore(db), alice, bob, age: async (id, at) => void (await db.execute(sql`update orders set created_at = ${at.toISOString()} where id = ${id}`)) },
    { name: "memory", store: memory, alice, bob, age: async (id, at) => memory.age(id, at) },
  ];
}

describe("order stores", () => {
  it("number each site's orders 1, 2, 3 … even when they arrive at once", async () => {
    for (const { name, store, alice, bob } of await stores()) {
      const placed = await Promise.all(Array.from({ length: 25 }, () => store.place(input(alice, newOrderToken().hash))));
      expect(placed.map((o) => o.seq).sort((a, b) => a - b), name).toEqual(Array.from({ length: 25 }, (_, i) => i + 1));
      expect(new Set(placed.map((o) => o.number)).size, name).toBe(25);
      // Another site starts at its own A-0001.
      expect((await store.place(input(bob, newOrderToken().hash))).number, name).toBe("A-0001");
    }
  }, 60_000);

  it("find an order by its tracking secret only", async () => {
    for (const { name, store, alice } of await stores()) {
      const t = newOrderToken();
      const o = await store.place(input(alice, t.hash));
      expect(o, name).toMatchObject({ number: "A-0001", status: "placed", totalMinor: 10000, currency: "ETB", name: "Abebe", phone: "0911223344", lang: "am" });
      expect((await store.byToken(alice, o.seq, t.hash))?.id, name).toBe(o.id);
      expect(await store.byToken(alice, o.seq, newOrderToken().hash), name).toBeNull();
      expect(await store.byToken(alice, o.seq + 1, t.hash), name).toBeNull();
    }
  }, 30_000);

  it("take a customer's claim, then only the owner's confirm, ready and delivered, with an audit trail", async () => {
    for (const { name, store, alice } of await stores()) {
      const t = newOrderToken();
      const o = await store.place(input(alice, t.hash));
      expect(await store.claim(alice, o.seq, newOrderToken().hash, "FT1234567", "cbe"), name).toEqual({ ok: false, error: "not_found" });
      const claimed = await store.claim(alice, o.seq, t.hash, "FT1234567", "cbe");
      expect(claimed.ok && claimed.order, name).toMatchObject({ status: "payment_claimed", txRef: "FT1234567", txMethod: "cbe", claimedAt: expect.any(Date) });
      // Owner steps in order; a wrong step says where it is.
      expect(await store.act("alice", alice, o.seq, "ready"), name).toEqual({ ok: false, error: "wrong_status", status: "payment_claimed" });
      expect((await store.act("alice", alice, o.seq, "confirm")).ok, name).toBe(true);
      expect(await store.claim(alice, o.seq, t.hash, "FT9999999", "cbe"), name).toEqual({ ok: false, error: "wrong_status", status: "confirmed" });
      expect((await store.act("alice", alice, o.seq, "ready")).ok, name).toBe(true);
      const done = await store.act("alice", alice, o.seq, "deliver");
      expect(done.ok && done.order, name).toMatchObject({ status: "delivered", confirmedAt: expect.any(Date), readyAt: expect.any(Date), deliveredAt: expect.any(Date), txRef: "FT1234567" });
      expect(await store.act("alice", alice, o.seq, "cancel"), name).toEqual({ ok: false, error: "wrong_status", status: "delivered" });
      const got = await store.get("alice", alice, o.seq);
      expect(got?.events.map((e) => [e.actor, e.kind, e.from, e.to]), name).toEqual([
        ["customer", "placed", null, "placed"],
        ["customer", "claim", "placed", "payment_claimed"],
        ["owner", "confirm", "payment_claimed", "confirmed"],
        ["owner", "ready", "confirmed", "ready"],
        ["owner", "deliver", "ready", "delivered"],
      ]);
      // `paid` never comes from the owner's buttons.
      const second = await store.place(input(alice, newOrderToken().hash));
      expect(await store.act("alice", alice, second.seq, "paid"), name).toEqual({ ok: false, error: "not_allowed" });
    }
  }, 60_000);

  it("keep owners apart: bob can't list, read, change or count alice's orders", async () => {
    for (const { name, store, alice, bob } of await stores()) {
      const o = await store.place(input(alice, newOrderToken().hash));
      await store.place(input(bob, newOrderToken().hash));
      expect(await store.list("bob", alice), name).toEqual([]);
      expect(await store.get("bob", alice, o.seq), name).toBeNull();
      expect(await store.act("bob", alice, o.seq, "confirm"), name).toEqual({ ok: false, error: "not_found" });
      expect(await store.waiting("bob", alice), name).toBe(0);
      expect((await store.get("alice", alice, o.seq))?.order.status, name).toBe("placed");
      expect((await store.list("alice", alice)).map((x) => x.id), name).toEqual([o.id]);
      expect(await store.waiting("alice", alice), name).toBe(1);
      // The bot's lookup by number only finds the asker's own sites.
      expect(await store.findProjects("alice", 1), name).toEqual([alice]);
      expect(await store.findProjects("bob", 1), name).toEqual([bob]);
    }
  }, 30_000);

  it("filter by status, newest first", async () => {
    for (const { name, store, alice } of await stores()) {
      const a = await store.place(input(alice, newOrderToken().hash));
      const b = await store.place(input(alice, newOrderToken().hash));
      await store.act("alice", alice, a.seq, "cancel");
      expect((await store.list("alice", alice, { statuses: ["placed"] })).map((o) => o.number), name).toEqual([b.number]);
      expect((await store.list("alice", alice)).map((o) => o.number), name).toEqual([b.number, a.number]);
      expect((await store.list("alice", alice, { statuses: ["cancelled"] }))[0]?.cancelledAt, name).toBeInstanceOf(Date);
    }
  }, 30_000);

  it(`clear personal fields after ${ORDER_RETENTION_DAYS} days, keeping lines and totals`, async () => {
    for (const { name, store, alice, age } of await stores()) {
      const t = newOrderToken();
      const old = await store.place(input(alice, t.hash));
      await store.claim(alice, old.seq, t.hash, "FT1234567", "telebirr");
      const fresh = await store.place(input(alice, newOrderToken().hash));
      await age(old.id, new Date(Date.now() - (ORDER_RETENTION_DAYS + 1) * DAY));
      expect(await anonymiseOldOrders(store, Date.now()), name).toBe(1);
      const gone = (await store.get("alice", alice, old.seq))!.order;
      expect(gone, name).toMatchObject({ name: null, phone: null, address: null, note: null, txRef: null, totalMinor: 10000, anonymisedAt: expect.any(Date) });
      expect(gone.lines, name).toHaveLength(1);
      expect((await store.get("alice", alice, fresh.seq))!.order.phone, name).toBe("0911223344");
      // Done once; a later claim can't put a reference back.
      expect(await anonymiseOldOrders(store, Date.now()), name).toBe(0);
      expect((await store.claim(alice, old.seq, t.hash, "FT7654321", "cbe")).ok, name).toBe(false);
    }
  }, 30_000);
});
