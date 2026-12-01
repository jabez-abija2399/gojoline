import { describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { DbProjectStore } from "@/lib/projects/db-store";
import { makeUser, testDb } from "@/test/db";
import { newSecret } from "@/lib/cloud/secret-token";
import { DbBookingStore } from "./db-store";
import { MemoryBookingStore } from "./memory-store";
import { DEFAULT_SETTINGS } from "./settings";
import type { Booking, BookingStore, PlaceBooking } from "./types";

const DAY = "2027-03-15";
const haircut = { key: "haircut", name: { en: "Haircut", am: "ጸጉር ቆረጣ" }, durationMin: 30, price: { amountMinor: 30000, currency: "ETB" as const } };
const token = () => newSecret("gojo-booking");
let n = 0;

/** A request from its own sender and phone unless told otherwise (the per-sender caps are tested apart). */
function input(projectId: string, tokenHash: string, over: Partial<PlaceBooking> = {}): PlaceBooking {
  n++;
  return {
    projectId,
    tokenHash,
    service: haircut,
    date: DAY,
    startMin: 9 * 60,
    people: 1,
    capacity: 1,
    heldCap: 100_000,
    expiresAt: new Date("2027-03-15T05:00:00Z"),
    sender: `sender-${n}`,
    phoneNorm: String(911000000 + n),
    maxOpen: 2,
    lang: "am",
    contact: { name: "Abebe", phone: "0911223344", note: "First time" },
    ...over,
  };
}
const book = async (store: BookingStore, i: PlaceBooking): Promise<Booking | null> => {
  const r = await store.place(i);
  return r.ok ? r.booking : null;
};

async function stores(): Promise<{ name: string; store: BookingStore; alice: string; bob: string; db?: Awaited<ReturnType<typeof testDb>> }[]> {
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
    { name: "db", store: new DbBookingStore(db), alice, bob, db },
    { name: "memory", store: new MemoryBookingStore(async (id) => owners.get(id) ?? null), alice, bob },
  ];
}

describe("booking stores", () => {
  it("never double-book: two requests for the last place, one wins; the place comes back on cancel", async () => {
    for (const { name, store, alice } of await stores()) {
      const [a, b] = await Promise.all([store.place(input(alice, token().hash)), store.place(input(alice, token().hash))]);
      expect([a.ok, b.ok].filter(Boolean), name).toHaveLength(1);
      expect([a, b].find((x) => !x.ok), name).toEqual({ ok: false, reason: "full" });
      const won = (a.ok ? a.booking : b.ok ? b.booking : null)!;
      expect(won, name).toMatchObject({ number: "B-0001", status: "requested", date: DAY, time: "09:00", endTime: "09:30", people: 1 });
      expect(won.startAt.toISOString(), name).toBe("2027-03-15T06:00:00.000Z");
      expect(await book(store, input(alice, token().hash, { startMin: 9 * 60 + 15 })), name).toBeNull();
      expect((await book(store, input(alice, token().hash, { startMin: 9 * 60 + 30 })))?.number, name).toBe("B-0002");
      const load = (await store.load(alice, DAY, DAY)).get(DAY)!;
      expect(load.cells.slice(106, 121), name).toEqual([0, 0, ...Array(12).fill(1), 0]);
      // Two requests of 30 minutes hold 60 people-minutes.
      expect(load.held, name).toBe(60);
      expect((await store.act("alice", alice, 1, "cancel")).ok, name).toBe(true);
      const after = (await store.load(alice, DAY, DAY)).get(DAY)!;
      expect(after.cells.slice(108, 115), name).toEqual([0, 0, 0, 0, 0, 0, 1]);
      expect(after.held, name).toBe(30);
      // Confirming lets go of the hold share, not of the places.
      expect((await store.act("alice", alice, 2, "confirm")).ok, name).toBe(true);
      expect((await store.load(alice, DAY, DAY)).get(DAY)!, name).toMatchObject({ held: 0 });
      expect((await store.load(alice, DAY, DAY)).get(DAY)!.cells[114], name).toBe(1);
      expect((await book(store, input(alice, token().hash)))?.number, name).toBe("B-0003");
    }
  }, 60_000);

  it("fill the capacity exactly, with parties, and number each site on its own", async () => {
    for (const { name, store, alice, bob } of await stores()) {
      const placed = await Promise.all(Array.from({ length: 6 }, () => book(store, input(alice, token().hash, { capacity: 5, people: 2 }))));
      expect(placed.filter(Boolean), name).toHaveLength(2);
      expect((await book(store, input(alice, token().hash, { capacity: 5, people: 1 })))?.number, name).toBe("B-0003");
      expect(await book(store, input(alice, token().hash, { capacity: 5, people: 1 })), name).toBeNull();
      expect((await book(store, input(bob, token().hash)))?.number, name).toBe("B-0001");
    }
  }, 60_000);

  it("allow at most 2 open requests per sender and per phone, even at the same moment (PoC: one sender closing a week)", async () => {
    for (const { name, store, alice } of await stores()) {
      // One sender tries 6 times across the day at once: 2 get through, the rest are refused.
      const tries = await Promise.all(Array.from({ length: 6 }, (_, i) => store.place(input(alice, token().hash, { startMin: 9 * 60 + i * 30, sender: "flood", capacity: 3 }))));
      expect(tries.filter((r) => r.ok), name).toHaveLength(2);
      expect(tries.filter((r) => !r.ok).map((r) => !r.ok && r.reason), name).toEqual(["sender", "sender", "sender", "sender"]);
      // Many senders, one phone: the same.
      const phone = await Promise.all(Array.from({ length: 4 }, (_, i) => store.place(input(alice, token().hash, { startMin: 13 * 60 + i * 30, phoneNorm: "911223344", capacity: 3 }))));
      expect(phone.filter((r) => r.ok), name).toHaveLength(2);
      expect(phone.filter((r) => !r.ok).every((r) => !r.ok && r.reason === "phone"), name).toBe(true);
      // Once the owner confirms one, that sender may ask again.
      const first = tries.find((r) => r.ok)!;
      if (first.ok) await store.act("alice", alice, first.booking.seq, "confirm");
      expect((await store.place(input(alice, token().hash, { startMin: 15 * 60, sender: "flood", capacity: 3 }))).ok, name).toBe(true);
    }
  }, 60_000);

  it("keep unconfirmed requests to the day's hold share (busy), and refuse blocked phones", async () => {
    for (const { name, store, alice } of await stores()) {
      // 90 people-minutes may be held: three half hours, then busy.
      for (let i = 0; i < 3; i++) expect((await store.place(input(alice, token().hash, { startMin: 9 * 60 + i * 30, heldCap: 90 }))).ok, name).toBe(true);
      expect(await store.place(input(alice, token().hash, { startMin: 11 * 60, heldCap: 90 })), name).toEqual({ ok: false, reason: "busy" });
      expect(await store.setBlocked("alice", alice, "911555666", true), name).toBe(true);
      expect(await store.setBlocked("bob", alice, "911555667", true), name).toBe(false);
      expect(await store.blocked("alice", alice), name).toEqual(["911555666"]);
      expect(await store.place(input(alice, token().hash, { startMin: 14 * 60, phoneNorm: "911555666" })), name).toEqual({ ok: false, reason: "blocked" });
      expect(await store.setBlocked("alice", alice, "911555666", false), name).toBe(true);
      expect((await store.place(input(alice, token().hash, { startMin: 14 * 60, phoneNorm: "911555666" }))).ok, name).toBe(true);
    }
  }, 60_000);

  it("let lapsed holds go: they expire and give their places and hold back", async () => {
    for (const { name, store, alice } of await stores()) {
      const b = (await book(store, input(alice, token().hash, { expiresAt: new Date("2027-03-14T10:00:00Z") })))!;
      await book(store, input(alice, token().hash, { startMin: 10 * 60, expiresAt: new Date("2027-03-15T05:00:00Z") }));
      expect(await store.expire(new Date("2027-03-14T11:00:00Z")), name).toBe(1);
      const got = await store.get("alice", alice, b.seq);
      expect(got?.booking.status, name).toBe("expired");
      expect(got?.events.at(-1), name).toMatchObject({ actor: "system", kind: "expire", to: "expired" });
      const load = (await store.load(alice, DAY, DAY)).get(DAY)!;
      expect(load.cells[108], name).toBe(0);
      expect(load.held, name).toBe(30);
      // The time is free again.
      expect((await book(store, input(alice, token().hash)))?.number, name).toBe("B-0003");
    }
  }, 60_000);

  it("refuse to confirm a lapsed request before the sweep, and count only what was really booked this month", async () => {
    for (const { name, store, alice } of await stores()) {
      const lapsed = (await book(store, input(alice, token().hash, { expiresAt: new Date(Date.now() - 1000) })))!;
      expect(await store.act("alice", alice, lapsed.seq, "confirm"), name).toEqual({ ok: false, error: "wrong_status", status: "expired" });
      const t = token();
      const mine = (await book(store, input(alice, t.hash, { startMin: 10 * 60 })))!;
      await store.customerCancel(alice, mine.seq, t.hash, new Date("2027-03-14T00:00:00Z"));
      const kept = (await book(store, input(alice, token().hash, { startMin: 11 * 60 })))!;
      await store.act("alice", alice, kept.seq, "cancel");
      await store.expire(new Date());
      // The lapsed one and the customer's own cancel don't count; the owner's cancel does.
      expect(await store.countSince(alice, new Date(Date.now() - 60_000)), name).toBe(1);
    }
  }, 60_000);

  it("drop past days' booked places (housekeeping), keeping later days", async () => {
    for (const { name, store, alice } of await stores()) {
      await book(store, input(alice, token().hash));
      await book(store, input(alice, token().hash, { date: "2027-03-17" }));
      expect(await store.prune("2027-03-16"), name).toBe(1);
      expect([...(await store.load(alice, "2027-03-01", "2027-03-31")).keys()], name).toEqual(["2027-03-17"]);
    }
  }, 60_000);

  it("cancel every open request from one phone at once (owner-scoped), and count refusals per day", async () => {
    for (const { name, store, alice } of await stores()) {
      await book(store, input(alice, token().hash, { phoneNorm: "911777888" }));
      await book(store, input(alice, token().hash, { startMin: 10 * 60, phoneNorm: "911777888" }));
      await book(store, input(alice, token().hash, { startMin: 11 * 60 }));
      expect(await store.cancelRequestsFromPhone("bob", alice, "911777888"), name).toBe(0);
      expect(await store.cancelRequestsFromPhone("alice", alice, "911777888"), name).toBe(2);
      expect((await store.list("alice", alice, { statuses: ["requested"] })).map((b) => b.number), name).toEqual(["B-0003"]);
      await store.noteRefused(alice, DAY);
      await store.noteRefused(alice, DAY);
      expect(await store.refusedOn("alice", alice, DAY), name).toBe(2);
      expect(await store.refusedOn("bob", alice, DAY), name).toBe(0);
      expect(await store.countSince(alice, new Date(Date.now() - 60_000)), name).toBe(3);
    }
  }, 60_000);

  it("follow the status flow; a customer cancels with the secret only, until the cut-off", async () => {
    for (const { name, store, alice } of await stores()) {
      const t = token();
      const b = (await book(store, input(alice, t.hash)))!;
      expect((await store.byToken(alice, b.seq, t.hash))?.id, name).toBe(b.id);
      expect(await store.byToken(alice, b.seq, token().hash), name).toBeNull();
      expect(await store.act("alice", alice, b.seq, "done"), name).toEqual({ ok: false, error: "wrong_status", status: "requested" });
      expect((await store.act("alice", alice, b.seq, "confirm")).ok, name).toBe(true);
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
      const b = (await book(store, input(alice, token().hash)))!;
      expect(await store.get("bob", alice, b.seq), name).toBeNull();
      expect(await store.list("bob", alice, {}), name).toEqual([]);
      expect((await store.act("bob", alice, b.seq, "confirm")).ok, name).toBe(false);
      expect(await store.findProjects("bob", b.seq), name).toEqual([]);
      expect(await store.hasAny("bob", alice), name).toBe(false);
      expect(await store.getSetup("bob", alice), name).toBeNull();
      expect(await store.saveSetup("bob", alice, { ...DEFAULT_SETTINGS, enabled: true }, [haircut]), name).toBe(false);
      expect(await store.blocked("bob", alice), name).toEqual([]);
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
      expect(s.settings, name).toMatchObject({ enabled: true, capacity: 3, holdHours: 24 });
      expect(s.services, name).toEqual([braids, { ...haircut, durationMin: 45 }]);
      expect(await store.saveSetup("alice", alice, DEFAULT_SETTINGS, []), name).toBe(true);
      expect((await store.publicSetup(alice)).services, name).toEqual([]);
    }
  }, 60_000);

  it("clear personal fields later, and page the morning agenda by owner with counts", async () => {
    for (const { name, store, alice, bob, db } of await stores()) {
      // The database's agenda joins the owners' linked Telegram chats (only they get a digest).
      if (db) await db.execute(sql`insert into telegram_links (user_id, chat_id, locale) values ('alice', '41', 'am'), ('bob', '42', 'en')`);
      for (let i = 0; i < 3; i++) await book(store, input(alice, token().hash, { startMin: 9 * 60 + i * 60 }));
      await book(store, input(bob, token().hash));
      const first = await store.agenda(DAY, { owners: 1, perSite: 2 });
      expect(first.map((s) => [s.ownerId, s.bookings.map((b) => b.number), s.total, s.waiting]), name).toEqual([["alice", ["B-0001", "B-0002"], 3, 3]]);
      expect((await store.agenda(DAY, { afterOwner: "alice", owners: 1 })).map((s) => s.ownerId), name).toEqual(["bob"]);
      if (db) expect(first[0], name).toMatchObject({ siteName: "Selam Salon", chat: { chatId: "41", locale: "am" } });
      expect(await store.digestSent([alice, bob], DAY), name).toEqual(new Set());
      await store.markDigest(alice, DAY);
      expect(await store.digestSent([alice, bob], DAY), name).toEqual(new Set([alice]));
      expect(await store.anonymise(new Date("2027-03-16T00:00:00Z")), name).toBe(4);
      expect((await store.get("alice", alice, 1))?.booking, name).toMatchObject({ name: null, phone: null, note: null });
    }
  }, 60_000);

  it("clear the sender and phone keys at retention, and check the database's own rules", async () => {
    const [{ store, alice, db }] = await stores();
    await book(store, input(alice, token().hash));
    await store.anonymise(new Date("2027-04-01T00:00:00Z"));
    const row = (await db!.execute(sql`select phone_norm, sender_hash from bookings`)) as unknown as { rows: Record<string, unknown>[] };
    expect(row.rows[0]).toEqual({ phone_norm: null, sender_hash: null });
    await expect(db!.execute(sql`insert into bookings (project_id, seq, token_hash, service_key, service, day, start_min, start_at, end_at, cell_from, cell_to, people) values (${alice}, 9, 'x', 'k', '{}'::jsonb, '2027-01-01', 0, now(), now(), 10, 5, 1)`)).rejects.toThrow();
  }, 30_000);
});
