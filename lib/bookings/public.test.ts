import { beforeEach, describe, expect, it } from "vitest";
import type { PublicSite } from "@/lib/cloud/types";
import { MemoryRateLimiter } from "@/lib/rate-limit";
import { addisToUtc } from "@/templates/site/src/lib/booking-time";
import { BookingReadCache } from "./cache";
import { MemoryBookingStore } from "./memory-store";
import { cancelByCustomer, openTimes, realPhone, requestBooking, senderSecretOf, trackBooking, units, type PublicBookingDeps } from "./public";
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
  store = new MemoryBookingStore(async (id) => (id === PROJECT ? "alice" : null), () => now);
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

describe("flood protection (security review, 2026-12-01)", () => {
  it("PoC: one sender can hold at most 2 open requests per site, and so can one phone from many networks", async () => {
    await store.saveSetup("alice", PROJECT, { ...DEFAULT_SETTINGS, enabled: true, capacity: 5, maxPeople: 1, leadHours: 1 }, keyServices([{ name: { en: "Haircut" }, durationMin: 30 }]));
    const ip = "2001:db8:aa::1";
    expect((await book({ time: "09:00", phone: "0911000001" }, { ip })).status).toBe(201);
    // Another address in the same /48, another phone: the same sender.
    expect((await book({ time: "09:30", phone: "0911000002" }, { ip: "2001:db8:aa:ff::9" })).status).toBe(201);
    expect((await book({ time: "10:00", phone: "0911000003" }, { ip })).body).toEqual({ error: "too_many_open" });
    // One phone from many networks.
    expect((await book({ time: "13:00", phone: "+251 922 000 000" }, { ip: "10.1.0.1" })).status).toBe(201);
    expect((await book({ time: "13:30", phone: "0922000000" }, { ip: "10.1.0.2" })).status).toBe(201);
    expect((await book({ time: "14:00", phone: "0922 00 00 00" }, { ip: "10.1.0.3" })).body).toEqual({ error: "too_many_open" });
    // The owner sees the refusals.
    await new Promise((r) => setTimeout(r, 0));
    expect(await store.refusedOn("alice", PROJECT, MON)).toBe(2);
  });

  it("PoC: requests can't hold more than half a day; the rest is 'busy'", async () => {
    // Monday 9–12 and 1–5 (7 hours) at capacity 1: 210 minutes may be held, so 7 half hours.
    const statuses: number[] = [];
    for (const [i, time] of ["09:00", "09:30", "10:00", "10:30", "11:00", "11:30", "13:00", "13:30"].entries()) statuses.push((await book({ time, phone: `09110000${10 + i}` }, { ip: `10.2.0.${i}` })).status);
    expect(statuses).toEqual([201, 201, 201, 201, 201, 201, 201, 409]);
    expect((await book({ time: "14:00", phone: "0911999999" }, { ip: "10.2.1.1" })).body).toEqual({ error: "busy" });
    const days = (await openTimes(deps, { ...input(), query: { days: "1" } })).body.days as { busy?: boolean }[];
    expect(days[0]).toMatchObject({ busy: true });
  });

  it("weighs each sender's day by the time taken, and spends no allowance on full times", async () => {
    let plans = 0;
    deps.entitlements = async () => (plans++, { answersPerMonth: 2_000, telegramNotify: true });
    // Braids take 2 hours: each request costs 2 of the sender's 10 units a day.
    const statuses: number[] = [];
    for (const [i, time] of ["09:00", "13:00", "09:00", "13:00", "09:00", "13:00"].entries()) statuses.push((await book({ service: "braids", time, date: i < 2 ? MON : i < 4 ? "2027-03-16" : "2027-03-17", phone: `0933${i}00000` }, { ip: i < 6 ? "10.3.0.1" : "x" })).status);
    expect(statuses.filter((s) => s === 429).length).toBeGreaterThan(0);
    // A full time is refused before the plan is even looked up.
    plans = 0;
    expect((await book({ service: "braids", time: "09:00", phone: "0944000000" }, { ip: "10.3.0.9" })).body).toEqual({ error: "full" });
    expect(plans).toBe(0);
  });

  it("counts the plan's monthly allowance from bookings really stored", async () => {
    deps.entitlements = async () => ({ answersPerMonth: 1, telegramNotify: true });
    expect((await book({ time: "09:00", phone: "0955000000" }, { ip: "10.4.0.1" })).status).toBe(201);
    expect((await book({ time: "13:00", phone: "0955000001" }, { ip: "10.4.0.2" })).body).toEqual({ error: "plan_limit" });
  });

  it("refuses blocked phones and lets lapsed holds go back to everyone", async () => {
    await store.setBlocked("alice", PROJECT, "911555666", true);
    expect((await book({ phone: "+251911555666" }, { ip: "10.5.0.1" })).body).toEqual({ error: "refused" });
    const placed = await book({ time: "09:00", phone: "0966000000" }, { ip: "10.5.0.2" });
    // Held 24 h after the request at most, or until the start minus the lead time (1 h): 08:00.
    expect(placed.body.expiresAt).toBe(new Date(addisToUtc(MON, 8 * 60)).toISOString());
    expect(placed.body.cancelHours).toBe(2);
    await store.expire(new Date(addisToUtc(MON, 8 * 60)));
    expect((await book({ time: "09:00", phone: "0966000001" }, { ip: "10.5.0.3" })).status).toBe(201);
  });

  it("shows no more places than one booking may take, and reads nothing past the horizon", async () => {
    await store.saveSetup("alice", PROJECT, { ...DEFAULT_SETTINGS, enabled: true, capacity: 5, maxPeople: 2, leadHours: 1, horizonDays: 3 }, keyServices([{ name: { en: "Haircut" }, durationMin: 30 }]));
    deps.cache.forget(PROJECT);
    const r = await openTimes(deps, { ...input(), query: { days: "1" } });
    expect((r.body.days as { slots: { left: number }[] }[])[0]!.slots[0]!.left).toBe(2);
    expect(r.body.lastDay).toBe("2027-03-18");
    let reads = 0;
    const load = store.load.bind(store);
    store.load = async (...a) => {
      reads++;
      return load(...a);
    };
    deps.cache.forget(PROJECT);
    expect((await openTimes(deps, { ...input(), query: { from: "2027-04-01" } })).body.days).toEqual([]);
    expect(reads).toBe(0);
  });

  it("books a service with a long name repeated (keys cut before numbering)", async () => {
    const long = "Very long service name ".repeat(5).trim();
    await store.saveSetup("alice", PROJECT, { ...DEFAULT_SETTINGS, enabled: true, leadHours: 1 }, keyServices([{ name: { en: long }, durationMin: 30 }, { name: { en: long }, durationMin: 60 }]));
    deps.cache.forget(PROJECT);
    const services = (await openTimes(deps, { ...input(), query: {} })).body.services as { key: string }[];
    expect((await book({ service: services[1]!.key, phone: "0977000000" }, { ip: "10.6.0.1" })).status).toBe(201);
  });
});

describe("pre-merge verification fixes (2026-12-01)", () => {
  it("N1: a big party can book (one request is charged at most the day's units), but a sender is still capped across requests", async () => {
    await store.saveSetup("alice", PROJECT, { ...DEFAULT_SETTINGS, enabled: true, capacity: 12, maxPeople: 12, leadHours: 1 }, keyServices([{ name: { en: "Braids" }, durationMin: 120 }, { name: { en: "Trim" }, durationMin: 30 }]));
    // 6 people × 2 hours = 12 units, more than the 10 a day: still books.
    expect((await book({ service: "braids", time: "09:00", people: 6, phone: "0912000001" }, { ip: "10.8.0.1" })).status).toBe(201);
    // The same sender's day is then used up, even for a short one.
    expect((await book({ service: "trim", time: "13:00", people: 1, phone: "0912000002" }, { ip: "10.8.0.1" })).body).toEqual({ error: "too_many" });
    // 11 people × 1 hour from another sender: books too.
    expect((await book({ service: "braids", time: "13:00", people: 6, phone: "0912000003" }, { ip: "10.8.0.2" })).status).toBe(201);
  });

  it("N2: customers' own cancels and lapsed requests don't use the monthly allowance; one sender gets a tenth of it", async () => {
    deps.entitlements = async () => ({ answersPerMonth: 2, telegramNotify: true });
    const a = await book({ time: "09:00", phone: "0913000001" }, { ip: "10.9.0.1" });
    expect(a.status).toBe(201);
    const c = await cancelByCustomer(deps, { ...input({ ip: "10.9.0.1" }), number: String(a.body.number), body: { t: String(a.body.token) } });
    expect(c.status).toBe(200);
    expect((await book({ time: "09:30", phone: "0913000002" }, { ip: "10.9.0.2" })).status).toBe(201);
    expect((await book({ time: "10:00", phone: "0913000003" }, { ip: "10.9.0.3" })).status).toBe(201);
    // Two really booked: the plan's 2 are used.
    expect((await book({ time: "13:00", phone: "0913000004" }, { ip: "10.9.0.4" })).body).toEqual({ error: "plan_limit" });
    // Per sender: at most max(5, a tenth of the plan) a month, even when each is cancelled again.
    deps.entitlements = async () => ({ answersPerMonth: 20, telegramNotify: true });
    deps.limits = { perIpPerMinute: 100, perIpPerDay: 100 };
    const statuses: number[] = [];
    for (let i = 0; i < 6; i++) {
      const r = await book({ time: "13:00", phone: `09150000${10 + i}` }, { ip: "10.9.1.1" });
      statuses.push(r.status);
      if (r.status === 201) await cancelByCustomer(deps, { ...input({ ip: "10.9.1.1" }), number: String(r.body.number), body: { t: String(r.body.token) } });
    }
    expect(statuses).toEqual([201, 201, 201, 201, 201, 429]);
    expect(units(30, 1)).toBe(1);
  });

  it("N3: a phone needs at least 9 digits (the caps and the block list compare the last 9)", async () => {
    expect(realPhone("0911 22 33 44")).toBe(true);
    expect(realPhone("+251 911 223 344")).toBe(true);
    expect(realPhone("12-34-56")).toBe(false);
    expect((await book({ phone: "123 456 78" }, { ip: "10.10.0.1" })).body).toMatchObject({ field: "phone" });
  });

  it("N5: a lapsed request reads as expired on the customer's page and can't be confirmed before the sweep", async () => {
    const placed = await book({ time: "09:00", phone: "0914000001" }, { ip: "10.11.0.1" });
    // Its hold ends at 08:00 (start minus the 1 h lead time).
    now = addisToUtc(MON, 8 * 60 + 1);
    const seen = await trackBooking(deps, { ...input(), number: String(placed.body.number), token: String(placed.body.token) });
    expect(seen.body).toMatchObject({ status: "expired", canCancel: false, expiresAt: null });
    expect(await store.act("alice", PROJECT, 1, "confirm")).toEqual({ ok: false, error: "wrong_status", status: "expired" });
  });

  it("never keys senders with the development key in production", () => {
    const env = process.env.NODE_ENV;
    try {
      (process.env as Record<string, string>).NODE_ENV = "production";
      expect(() => senderSecretOf(undefined)).toThrow(/BETTER_AUTH_SECRET/);
      expect(senderSecretOf("s3cret")).toBe("s3cret");
    } finally {
      (process.env as Record<string, string | undefined>).NODE_ENV = env;
    }
  });
});
