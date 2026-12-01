import { describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { DbProjectStore } from "@/lib/projects/db-store";
import { makeUser, testDb } from "@/test/db";
import { newSecret } from "@/lib/cloud/secret-token";
import { DbBookingStore } from "./db-store";
import { MemoryBookingStore } from "./memory-store";
import { DEFAULT_SETTINGS } from "./settings";
import type { BookingStore, PlaceBooking } from "./types";

const DAY = "2027-03-15";
const haircut = { key: "haircut", name: { en: "Haircut", am: "ጸጉር ቆረጣ" }, durationMin: 30, price: { amountMinor: 30000, currency: "ETB" as const } };
const token = () => newSecret("gojo-booking");

function input(projectId: string, tokenHash: string, over: Partial<PlaceBooking> = {}): PlaceBooking {
  return { projectId, tokenHash, service: haircut, date: DAY, startMin: 9 * 60, people: 1, capacity: 1, lang: "am", contact: { name: "Abebe", phone: "0911223344", note: "First time" }, ...over };
}

async function stores(): Promise<{ name: string; store: BookingStore; alice: string; bob: string }[]> {
  const db = await testDb();
  await makeUser(db, "alice");
  await makeUser(db, "bob");
  const projects = new DbProjectStore(db);
  const alice = (await projects.createProject("alice", { name: "Selam Salon", locale: "en" })).id;
  const bob = (await projects.createProject("bob", { name: "Bob's", locale: "en" })).id;
  const owners = new Map([
    [alice, "alice"],
    [bob, "bob"],
  ]);
  return [
    { name: "db", store: new DbBookingStore(db), alice, bob },
    { name: "memory", store: new MemoryBookingStore(async (id) => owners.get(id) ?? null), alice, bob },
  ];
}

describe("booking stores", () => {
  it("never double-book: two requests for the last place, one wins; the place comes back on cancel", async () => {
    for (const { name, store, alice } of await stores()) {
      const [a, b] = await Promise.all([store.place(input(alice, token().hash)), store.place(input(alice, token().hash))]);
      expect([a, b].filter(Boolean), name).toHaveLength(1);
      const won = (a ?? b)!;
      expect(won, name).toMatchObject({ number: "B-0001", status: "requested", date: DAY, time: "09:00", endTime: "09:30", people: 1 });
      expect(won.startAt.toISOString(), name).toBe("2027-03-15T06:00:00.000Z");
      // Overlapping (09:15 for 30 min) is refused too; right after (09:30) is fine.
      expect(await store.place(input(alice, token().hash, { startMin: 9 * 60 + 15 })), name).toBeNull();
      expect((await store.place(input(alice, token().hash, { startMin: 9 * 60 + 30 })))?.number, name).toBe("B-0002");
      const load = (await store.load(alice, DAY, DAY)).get(DAY)!;
      expect(load.slice(106, 121), name).toEqual([0, 0, ...Array(12).fill(1), 0]);
      expect((await store.act("alice", alice, 1, "cancel")).ok, name).toBe(true);
      expect((await store.load(alice, DAY, DAY)).get(DAY)!.slice(108, 115), name).toEqual([0, 0, 0, 0, 0, 0, 1]);
      expect((await store.place(input(alice, token().hash)))?.number, name).toBe("B-0003");
    }
  }, 60_000);

  it("fill the capacity exactly, with parties, and number each site on its own", async () => {
    for (const { name, store, alice, bob } of await stores()) {
      const placed = await Promise.all(Array.from({ length: 6 }, () => store.place(input(alice, token().hash, { capacity: 5, people: 2 }))));
      expect(placed.filter(Boolean), name).toHaveLength(2);
      expect((await store.place(input(alice, token().hash, { capacity: 5, people: 1 })))?.number, name).toBe("B-0003");
      expect(await store.place(input(alice, token().hash, { capacity: 5, people: 1 })), name).toBeNull();
      expect((await store.place(input(bob, token().hash)))?.number, name).toBe("B-0001");
    }
  }, 60_000);

  it("follow the status flow; a customer cancels with the secret only, until the cut-off", async () => {
    for (const { name, store, alice } of await stores()) {
      const t = token();
      const b = (await store.place(input(alice, t.hash)))!;
      expect((await store.byToken(alice, b.seq, t.hash))?.id, name).toBe(b.id);
      expect(await store.byToken(alice, b.seq, token().hash), name).toBeNull();
      expect(await store.act("alice", alice, b.seq, "done"), name).toEqual({ ok: false, error: "wrong_status", status: "requested" });
      expect((await store.act("alice", alice, b.seq, "confirm")).ok, name).toBe(true);
      // Too close to the start: refused, still confirmed.
      expect(await store.customerCancel(alice, b.seq, t.hash, new Date("2027-03-15T07:00:00Z")), name).toEqual({ ok: false, error: "too_late", status: "confirmed" });
      expect(await store.customerCancel(alice, b.seq, token().hash, new Date("2027-03-14T00:00:00Z")), name).toEqual({ ok: false, error: "not_found" });
      const c = await store.customerCancel(alice, b.seq, t.hash, new Date("2027-03-14T00:00:00Z"));
      expect(c.ok && c.booking, name).toMatchObject({ status: "cancelled", cancelledBy: "customer" });
      const got = await store.get("alice", alice, b.seq);
      expect(got?.events.map((e) => `${e.actor}:${e.kind}:${e.to}`), name).toEqual(["customer:requested:requested", "owner:confirm:confirmed", "customer:customer_cancel:cancelled"]);
    }
  }, 60_000);

  it("keep every owner to their own sites", async () => {
    for (const { name, store, alice } of await stores()) {
      const b = (await store.place(input(alice, token().hash)))!;
      expect(await store.get("bob", alice, b.seq), name).toBeNull();
      expect(await store.list("bob", alice, {}), name).toEqual([]);
      expect((await store.act("bob", alice, b.seq, "confirm")).ok, name).toBe(false);
      expect(await store.findProjects("bob", b.seq), name).toEqual([]);
      expect(await store.hasAny("bob", alice), name).toBe(false);
      expect(await store.getSetup("bob", alice), name).toBeNull();
      expect(await store.saveSetup("bob", alice, { ...DEFAULT_SETTINGS, enabled: true }, [haircut]), name).toBe(false);
      expect(await store.hasAny("alice", alice), name).toBe(true);
      expect((await store.list("alice", alice, {})).map((x) => x.number), name).toEqual(["B-0001"]);
    }
  }, 60_000);

  it("save the setup with its services in one go (renamed and removed ones included)", async () => {
    for (const { name, store, alice } of await stores()) {
      expect((await store.getSetup("alice", alice))?.saved, name).toBe(false);
      const braids = { key: "braids", name: { en: "Braids" }, durationMin: 120, price: null };
      expect(await store.saveSetup("alice", alice, { ...DEFAULT_SETTINGS, enabled: true, capacity: 3 }, [haircut, braids]), name).toBe(true);
      expect(await store.saveSetup("alice", alice, { ...DEFAULT_SETTINGS, enabled: true, capacity: 3 }, [braids, { ...haircut, durationMin: 45 }]), name).toBe(true);
      const s = await store.publicSetup(alice);
      expect(s.settings, name).toMatchObject({ enabled: true, capacity: 3 });
      expect(s.services, name).toEqual([braids, { ...haircut, durationMin: 45 }]);
      expect(await store.saveSetup("alice", alice, DEFAULT_SETTINGS, []), name).toBe(true);
      expect((await store.publicSetup(alice)).services, name).toEqual([]);
    }
  }, 60_000);

  it("expire unconfirmed requests past their start, clear personal fields later, list a day's agenda", async () => {
    for (const { name, store, alice } of await stores()) {
      const old = (await store.place(input(alice, token().hash)))!;
      const confirmed = (await store.place(input(alice, token().hash, { startMin: 10 * 60 })))!;
      await store.act("alice", alice, confirmed.seq, "confirm");
      expect((await store.agenda(DAY)).map((r) => `${r.ownerId}:${r.booking.number}`), name).toEqual(["alice:B-0001", "alice:B-0002"]);
      expect(await store.expire(new Date("2027-03-15T06:30:00Z")), name).toBe(1);
      expect((await store.get("alice", alice, old.seq))?.booking.status, name).toBe("expired");
      expect((await store.agenda(DAY)).map((r) => r.booking.number), name).toEqual(["B-0002"]);
      expect(await store.anonymise(new Date("2027-03-16T00:00:00Z")), name).toBe(2);
      expect((await store.get("alice", alice, confirmed.seq))?.booking, name).toMatchObject({ name: null, phone: null, note: null, status: "confirmed" });
    }
  }, 60_000);

  it("check the database's own rules (cells, numbers)", async () => {
    const db = await testDb();
    await makeUser(db, "carol");
    const p = (await new DbProjectStore(db).createProject("carol", { name: "C", locale: "en" })).id;
    await expect(db.execute(sql`insert into bookings (project_id, seq, token_hash, service_key, service, day, start_min, start_at, end_at, cell_from, cell_to, people) values (${p}, 1, 'x', 'k', '{}'::jsonb, '2027-01-01', 0, now(), now(), 10, 5, 1)`)).rejects.toThrow();
  }, 30_000);
});
