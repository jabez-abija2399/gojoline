import { beforeEach, describe, expect, it } from "vitest";
import type { PublicSite } from "@/lib/cloud/types";
import { MemoryRateLimiter } from "@/lib/rate-limit";
import { addisToUtc } from "@/templates/site/src/lib/booking-time";
import { BookingReadCache } from "./cache";
import { MemoryBookingStore } from "./memory-store";
import { cancelByCustomer, openTimes, requestBooking, trackBooking, type PublicBookingDeps } from "./public";
import { DEFAULT_SETTINGS, keyServices } from "./settings";
import type { Booking } from "./types";

const ORIGIN = "https://selam.sites.example";
const KEY = "site-key-123";
const PROJECT = "11111111-1111-4111-8111-111111111111";
const MON = "2027-03-15";
let now = addisToUtc(MON, 6 * 60);

let site: PublicSite;
let store: MemoryBookingStore;
let deps: PublicBookingDeps;
let alerts: { event: string; booking: Booking }[];

beforeEach(async () => {
  now = addisToUtc(MON, 6 * 60);
  site = { siteId: "s1", projectId: PROJECT, ownerId: "alice", siteKey: KEY, status: "published", url: ORIGIN, customDomain: null, offline: false };
  store = new MemoryBookingStore(async (id) => (id === PROJECT ? "alice" : null));
  alerts = [];
  await store.saveSetup(
    "alice",
    PROJECT,
    { ...DEFAULT_SETTINGS, enabled: true, capacity: 1, leadHours: 1, cancelHours: 2, maxPeople: 1 },
    keyServices([{ name: { en: "Haircut", am: "ጸጉር ቆረጣ" }, durationMin: 30, price: { amountMinor: 30000, currency: "ETB" } }, { name: { en: "Braids" }, durationMin: 120 }]),
  );
  deps = {
    store,
    cache: new BookingReadCache(store, () => now),
    limiter: new MemoryRateLimiter(),
    site: async (id) => (id === PROJECT ? site : null),
    entitlements: async () => ({ answersPerMonth: 2_000, telegramNotify: true }),
    notify: (event, booking) => void alerts.push({ event, booking }),
    now: () => now,
  };
});

const input = (over: Partial<Parameters<typeof requestBooking>[1]> = {}) => ({ projectId: PROJECT, origin: ORIGIN, siteKey: KEY, ip: "10.0.0.1", ...over });
const body = (over: Record<string, unknown> = {}) => ({ service: "haircut", date: MON, time: "09:00", people: 1, name: "Abebe", phone: "0911 22 33 44", lang: "en", _hp: "", _ms: 9000, ...over });
const book = (over: Record<string, unknown> = {}, i: Partial<Parameters<typeof requestBooking>[1]> = {}) => requestBooking(deps, { ...input(i), body: body(over) });

describe("open times on the site", () => {
  it("lists the services and two weeks of times for the chosen one, and needs the site's key and address", async () => {
    const r = await openTimes(deps, { ...input(), query: { service: "braids", days: "3" } });
    expect(r.status).toBe(200);
    expect(r.body.services).toEqual([
      { key: "haircut", name: { en: "Haircut", am: "ጸጉር ቆረጣ" }, durationMin: 30, price: { amountMinor: 30000, currency: "ETB" } },
      { key: "braids", name: { en: "Braids" }, durationMin: 120 },
    ]);
    expect(r.body.service).toBe("braids");
    const days = r.body.days as { date: string; slots: { t: string }[] }[];
    expect(days.map((d) => d.date)).toEqual([MON, "2027-03-16", "2027-03-17"]);
    // Two hours: 09:00, 09:30, 10:00 before lunch; 13:00 … 15:00 after.
    expect(days[0]!.slots.map((s) => s.t)).toEqual(["09:00", "09:30", "10:00", "13:00", "13:30", "14:00", "14:30", "15:00"]);
    expect((await openTimes(deps, { ...input({ siteKey: "wrong" }), query: {} })).status).toBe(403);
    expect((await openTimes(deps, { ...input({ origin: "https://evil.example" }), query: {} })).status).toBe(403);
    expect((await openTimes(deps, { ...input(), query: { days: "40" } })).status).toBe(400);
    site.offline = true;
    expect((await openTimes(deps, { ...input(), query: {} })).status).toBe(404);
  });

  it("says bookings are off when the owner hasn't switched them on", async () => {
    await store.saveSetup("alice", PROJECT, DEFAULT_SETTINGS, []);
    deps.cache.forget(PROJECT);
    expect((await openTimes(deps, { ...input(), query: {} })).body).toEqual({ error: "booking_off" });
  });
});

describe("a booking request", () => {
  it("stores it, answers with the number and private link, and the time is then taken", async () => {
    const r = await book();
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ number: "B-0001", status: "requested", date: MON, time: "09:00", endTime: "09:30", people: 1, canCancel: true, cancelledBy: null });
    expect(String(r.body.trackUrl)).toBe(`${ORIGIN}/my-booking#n=B-0001&t=${String(r.body.token)}`);
    expect(r.body.pageUrl).toBe(`${ORIGIN}/my-booking`);
    // Nothing personal in the answer; the owner is told.
    expect(JSON.stringify(r.body)).not.toContain("Abebe");
    expect(alerts.map((a) => a.event)).toEqual(["requested"]);
    const times = (await openTimes(deps, { ...input(), query: { days: "1" } })).body.days as { slots: { t: string }[] }[];
    expect(times[0]!.slots.map((s) => s.t)).not.toContain("09:00");
    // Booked again a moment later: full.
    expect((await book({}, { ip: "10.0.0.2" })).body).toEqual({ error: "full" });
  });

  it("lets only one of two requests for the last place through", async () => {
    const [a, b] = await Promise.all([book({}, { ip: "10.0.0.3" }), book({}, { ip: "10.0.0.4" })]);
    expect([a.status, b.status].sort()).toEqual([201, 409]);
  });

  it("refuses times it wouldn't offer, wrong fields, too many people and bad words", async () => {
    expect((await book({ time: "09:10" })).body).toEqual({ error: "not_open" });
    expect((await book({ time: "06:30" })).body).toEqual({ error: "not_open" });
    expect((await book({ date: "2027-03-14" })).body).toEqual({ error: "not_open" });
    expect((await book({ service: "nails" })).body).toMatchObject({ field: "service" });
    expect((await book({ people: 2 }, { ip: "10.0.1.3" })).body).toMatchObject({ field: "people" });
    expect((await book({ phone: "call me" }, { ip: "10.0.1.1" })).body).toMatchObject({ field: "phone" });
    expect((await book({ name: "" }, { ip: "10.0.1.2" })).body).toMatchObject({ field: "name" });
  });

  it("stores nothing from bots (hidden field, too fast) and limits one sender", async () => {
    expect((await book({ _hp: "x" })).status).toBe(202);
    expect((await book({ _ms: 200 })).status).toBe(202);
    expect(await store.list("alice", PROJECT, {})).toEqual([]);
    const tries = [];
    for (const time of ["09:00", "09:30", "10:00", "13:00", "13:30", "14:00"]) tries.push((await book({ time }, { ip: "10.9.9.9" })).status);
    expect(tries.at(-1)).toBe(429);
  });
});

describe("the booking page", () => {
  it("shows the booking with its secret only, and lets the customer cancel until the cut-off", async () => {
    const placed = await book({ time: "13:00" });
    const token = String(placed.body.token);
    expect((await trackBooking(deps, { ...input(), number: "B-0001", token })).body).toMatchObject({ status: "requested", service: { name: { en: "Haircut" } } });
    expect((await trackBooking(deps, { ...input(), number: "B-0001", token: "x".repeat(43) })).status).toBe(404);
    expect((await trackBooking(deps, { ...input(), number: "B-0002", token })).status).toBe(404);
    // 11:30: within 2 hours of 13:00, too late here.
    now = addisToUtc(MON, 11 * 60 + 30);
    expect((await cancelByCustomer(deps, { ...input(), number: "B-0001", body: { t: token } })).body).toMatchObject({ error: "too_late" });
    now = addisToUtc(MON, 10 * 60);
    const c = await cancelByCustomer(deps, { ...input(), number: "B-0001", body: { t: token } });
    expect(c.body).toMatchObject({ status: "cancelled", cancelledBy: "customer", canCancel: false });
    expect(alerts.map((a) => a.event)).toEqual(["requested", "cancelled"]);
    // The time is free again.
    expect((await book({ time: "13:00" }, { ip: "10.0.0.7" })).status).toBe(201);
  });
});
